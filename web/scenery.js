// One lake, four light conditions. Ridge positions and texture seeds stay fixed.
const Scenery=(()=>{
 const palettes={
  dawn:{sky:['#aecadd','#f9ddd4','#ffefcf'],water:['#ffedcd','#e1cdd1','#95b8c9'],ridges:['#c29894','#997f90','#706882','#365469'],sun:'#fffbd7',glow:'#ffce83',x:.64,y:.476},
  day:{sky:['#8abfe6','#c8e9f5','#fff8dc'],water:['#dbf0ea','#8bc7d2','#4a849e'],ridges:['#81b4c2','#588ca5','#38758a','#1b5061'],sun:'#fffefd',glow:'#ffffce',x:.76,y:.37},
  dusk:{sky:['#a7afdc','#ffb89c','#ffdb92'],water:['#ffcc91','#d2a0a0','#676d9d'],ridges:['#d08075','#9e6375','#614c6c','#313453'],sun:'#fff6bb',glow:'#ffb055',x:.4,y:.507},
  night:{sky:['#0c1935','#243e68','#9697b8'],water:['#7d8fb2','#375382','#111f3e'],ridges:['#4e5880','#374469','#253358','#101e38'],sun:'#f9fbff',glow:'#bbdaff',x:.7,y:.37}
 };

 function random(seed){
  return ()=>{
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   return seed/4294967296;
  };
 }

 // Interpolate fixed knots, adding finer ridges at successively smaller scales.
 function profile(knots,width,roughness,seed){
  const rand=random(seed);
  const points=Float32Array.from({length:width+1},(_,x)=>{
   const u=x/width*(knots.length-1),i=Math.floor(u);
   return knots[i]+((knots[i+1]??knots[i])-knots[i])*(u-i);
  });
  for(let step=width/16;step>1;step/=2){
   let start=0,end=0;
   for(let x=0;x<=width;x++){
    if(x===Math.ceil(Math.floor(x/step)*step)){
     start=end;end=(rand()-.5)*roughness;
    }
    points[x]+=start+(end-start)*(x/step%1);
   }
   roughness*=.6;
  }
  return points;
 }

 function render(canvas,width,height,phase){
  const ratio=Math.min(2,window.devicePixelRatio||1,2048/Math.max(width,height));
  canvas.width=Math.round(width*ratio);
  canvas.height=Math.round(height*ratio);
  const c=canvas.getContext('2d');
  if(!c)return;
  c.scale(ratio,ratio);
  const light=palettes[phase],night=phase==='night';
  const scale=Math.min(width,height),horizon=height*.56;
  const sx=width*light.x,sy=height*light.y;
  function gradient(top,bottom,colors){
   const g=c.createLinearGradient(0,top,0,bottom);
   colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
   return g;
  }
  function ellipse(x,y,rx,ry,color){
   c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();
  }
  function glow(x,y,r,color){
   const g=c.createRadialGradient(x,y,0,x,y,r);
   g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
   ellipse(x,y,r,r,g);
  }
  c.fillStyle=gradient(0,horizon,light.sky);c.fillRect(0,0,width,horizon+1);
  c.fillStyle=gradient(horizon,height,light.water);c.fillRect(0,horizon,width,height-horizon);
  const sky=random(47);
  if(night){
   for(let i=0;i<Math.round(width*height/1800);i++){
    const x=sky()*width,y=sky()*horizon,r=.3+Math.pow(sky(),6);
    if(r>1)glow(x,y,6,'#e0edff70');
    ellipse(x,y,r,r,'#f0f7ffb0');
   }
  }else{
   // Wisps of warm cloud. Leave open sky around the greeting.
   for(let i=0;i<9;i++){
    const x=sky()*width,y=height*(.315+sky()*.18);
    for(let j=0;j<70;j++){
     const t=sky()-.5;
     ellipse(x+t*width*.34,y+t*height*.008+sky()*3,sky()*width*.07,
      (.55-Math.abs(t))*scale*.017*sky(),light.sun+'0b');
    }
   }
  }
  const r=scale*(phase==='day'?.032:.045);
  glow(sx,sy,r*6,light.glow+(night?'32':'86'));
  glow(sx,sy,r*2,light.sun+'66');
  c.fillStyle=light.sun;
  c.beginPath();
  if(night){
   c.save();c.translate(sx,sy);c.rotate(-.48);
   c.arc(0,0,r,Math.PI/2,1.5*Math.PI);
   c.bezierCurveTo(-.54*r,-.4*r,-.54*r,.4*r,0,r);
   c.restore();
  }else c.arc(sx,sy,r,0,Math.PI*2);
  c.fill();

  const depth=Math.min(scale*.32,height*.213);
  const layers=[
   [.73,.52,.65,.44,.49,.36,.22,.31,.19,.18,.28,.39,.32,.46,.64,.55,.72],
   [.88,.74,.54,.5,.29,.18,.15,.09,.12,.06,.1,.23,.22,.34,.52,.45,.58],
   [.41,.44,.28,.17,.12,.03,-.1,-.12,-.1,-.07,.04,.08,.15,.26,.32,.56,.61],
   [.31,.24,.19,.08,-.02,-.1,-.1,-.1,-.1,-.1,-.1,-.1,-.06,.02,.12,.19,.33]
  ];
  layers.forEach((knots,i)=>{
   const points=profile(knots,width,.083,20+i);
   const base=horizon+i*height*.013,ink=light.ridges[i];
   function ridge(mirror){
    c.beginPath();c.moveTo(0,base);
    points.forEach((v,x)=>c.lineTo(x,base+mirror*depth*Math.max(0,v)));
    c.lineTo(width,base);c.closePath();
    c.fillStyle=gradient(base+mirror*depth*.7,base,[ink,ink+'d6',ink+(i<3?'30':'ad')]);
    c.fill();
   }
   ridge(-1);
   c.globalAlpha=.27;ridge(1);c.globalAlpha=1;
  });

  // A narrow wooded spit on the left gives scale to the distant slopes.
  const shore=random(110),bank=height*.63,extent=Math.round(width*.285);
  const line=profile([.07,.065,.024,.045,.02,.009,0],extent,.013,2);
  const pine=light.ridges[3];
  line.forEach((v,x)=>{
   const size=Math.max(0,v*scale);
   c.fillStyle=pine;c.fillRect(x,bank-size,1.1,size);
   c.fillStyle=pine+'55';c.fillRect(x,bank,1.1,size*.85);
   if(shore()>.26||x>extent*.88)return;
   const h=(.015+shore()**3*.072)*scale*(1-x/extent);
   for(let k=1;k<=7;k++){
    const radius=h*k*.02;
    const y=size+h*(1-k/9);
    c.fillStyle=pine;c.beginPath();c.moveTo(x,bank-y-h*.28);
    c.lineTo(x-radius,bank-y);c.lineTo(x+radius,bank-y);c.fill();
    c.fillStyle=pine+'42';c.fillRect(x-radius*.7,bank+y,radius*1.4,h*.15);
   }
  });
  const water=random(224);
  for(let i=0;i<width*2;i++){
   const t=water(),y=horizon+(height-horizon)*t;
   ellipse(water()*width,y,water()*scale*(.02+t*.08),.16+water()*.45,
    water()<.5?light.ridges[2]+'1c':light.sun+'38');
   if(t>.045&&i%3===0){
    const offset=(water()+water()-1)*r*(1+t*4);
    c.globalAlpha=(1-t)*.9;
    ellipse(sx+offset,y,.5+water()*r*(.18+t*.58),water()*.9+.15,light.sun);
    c.globalAlpha=1;
   }
  }
  if(!night){
   const flockX=width*(phase==='dusk'?.67:.32);
   for(const [dx,dy,factor] of [[-26,6,.55],[0,-4,.85],[21,10,.42],[34,3,.5]]){
    c.save();c.translate(flockX+dx,height*.398+dy);c.scale(factor,factor);
    c.rotate(-.17);c.fillStyle=light.ridges[3]+'cf';c.beginPath();
    c.moveTo(-11,-4);c.quadraticCurveTo(-4,-4,0,0);c.quadraticCurveTo(5,-5,12,-4);
    c.quadraticCurveTo(5,-3,0,2.6);c.quadraticCurveTo(-4,-2,-11,-4);c.fill();c.restore();
   }
  }
 }

 let frame;
 function paint(){
  const canvas=document.querySelector('#landscape'),phase=document.body.dataset.period;
  if(!phase||!canvas)return;
  const width=canvas.clientWidth,height=canvas.clientHeight;
  const key=[phase,width,height,window.devicePixelRatio].join('/');
  if(!width||!height||key===canvas.dataset.scene)return;
  render(canvas,width,height,phase);
  canvas.dataset.scene=key;
 }
 window.addEventListener('resize',()=>{
  cancelAnimationFrame(frame);frame=requestAnimationFrame(paint);
 });
 return {paint};
})();

// Array order is part of the local progress format. Backup files also carry the IDs.
const books = [
 {
  id: "CET4_T",
  name: "英语四级词汇",
  level: "CET-4",
  total: 2607,
  binding: "#416f59",
  englishTitle: "College English",
  title: "四级词汇",
  edition: "CET 4",
  description: "从四级词表开始，逐词回忆中文释义。",
  paper: "#c4e2cd",
  ink: "#224e3c",
  drawing: "<path d=\"M22 56q19-11 39 2q20-13 39-2v31q-22-9-39 2q-19-11-39-2z\" fill=\"currentColor\" opacity=\".18\"/><path d=\"M18 48q21-8 43 5q18-14 43-12v35q-22 0-43 13q-18-12-43-11zM61 53v34M26 56q12-3 25 3M70 56q12-7 23-7\"/><circle cx=\"77\" cy=\"25\" r=\"11\" fill=\"#e2ac65\" stroke=\"none\"/>"
 },
 {
  id: "CET6_T",
  name: "英语六级词汇",
  level: "CET-6",
  total: 2345,
  binding: "#405c7c",
  englishTitle: "College English",
  title: "六级词汇",
  edition: "CET 6",
  description: "学习六级考试词汇，遇到不熟悉的词可加入模糊单词。",
  paper: "#c4d9eb",
  ink: "#2d526e",
  drawing: "<circle cx=\"60\" cy=\"55\" r=\"32\"/><ellipse cx=\"60\" cy=\"55\" rx=\"14\" ry=\"32\" transform=\"rotate(24 60 55)\"/><path d=\"M30 43q27 19 59 23M34 74q18-3 35 9M58 89l-3 9m-15 2h34\"/><circle cx=\"84\" cy=\"34\" r=\"6\" fill=\"#e9a65c\" stroke=\"none\"/>"
 },
 {
  id: "KaoYan_3_T",
  name: "考研英语词汇",
  level: "考研",
  total: 3727,
  binding: "#ac6848",
  englishTitle: "Graduate English",
  title: "考研词汇",
  edition: "考研",
  description: "通过词卡学习考研词汇，按每日目标安排进度。",
  paper: "#edd3ab",
  ink: "#694628",
  drawing: "<path d=\"M14 84l32-45 15 21 16-27 31 51z\" fill=\"currentColor\" opacity=\".18\"/><path d=\"M13 85l33-46 16 23m-17 23l32-53 32 53zM66 51l10 4 7-8\"/><circle cx=\"34\" cy=\"26\" r=\"10\" fill=\"#d49a54\" stroke=\"none\"/>"
 },
 {
  id: "Level4luan_2_T",
  name: "英语专四词汇",
  level: "TEM-4",
  total: 4025,
  binding: "#766489",
  englishTitle: "English Major",
  title: "专四词汇",
  edition: "TEM 4",
  description: "面向英语专业四级备考，逐步积累专业英语词汇。",
  paper: "#e1d0e8",
  ink: "#594064",
  drawing: "<path d=\"M15 79q22-32 44-19t46-26M29 83h66\"/><path d=\"M46 70l8-24 31-30 14 13-32 30z\" fill=\"currentColor\" opacity=\".2\"/><path d=\"M46 70l8-24 31-30 14 13-32 30zM54 46l13 13M61 49l28-27\"/><circle cx=\"28\" cy=\"62\" r=\"5\" fill=\"#dc995c\" stroke=\"none\"/>"
 },
 {
  id: "Level8luan_2_T",
  name: "英语专八词汇",
  level: "TEM-8",
  total: 12197,
  binding: "#394b56",
  englishTitle: "English Major",
  title: "专八词汇",
  edition: "TEM 8",
  description: "面向英语专业八级备考，分组学习并复习到期词条。",
  paper: "#cadcda",
  ink: "#325650",
  drawing: "<path d=\"M22 83h78M25 77h71M30 68V46m14 22V46m15 22V46m15 22V46m15 22V46M19 39l41-22 42 22zM24 43h73\"/><circle cx=\"60\" cy=\"31\" r=\"4\" fill=\"#c4944b\" stroke=\"none\"/>"
 },
 {
  id: "XDF_CET6_Luan",
  name: "新东方六级词汇（乱序版）",
  level: "CET-6",
  total: 2396,
  binding: "#42724a",
  englishTitle: "New Oriental",
  title: "新东方六级词汇",
  edition: "乱序版",
  description: "按 30 个课时的乱序词表学习，收录单词与词组。",
  paper: "#d7e3b4",
  ink: "#475d34",
  drawing: "<path d=\"M22 79q27 10 37-18t36-31\" stroke-dasharray=\"3 5\"/><path d=\"M28 57q-9-26 18-27q1 21-18 27zm35 2q6-23 28-15q-8 21-28 15z\" fill=\"currentColor\" opacity=\".45\"/><circle cx=\"96\" cy=\"28\" r=\"7\" fill=\"#c89750\" stroke=\"none\"/>"
 },
 {
  id: "HongBao_2026",
  name: "考研英语红宝书",
  level: "考研",
  total: 4770,
  binding: "#98483d",
  englishTitle: "2026 Edition",
  title: "考研英语红宝书",
  edition: "2026",
  description: "采用 2026 版红宝书词表，按原词序积累考研词汇。",
  paper: "#f2ccbb",
  ink: "#783e33",
  drawing: "<path d=\"M17 74l68-17 18 8-67 18zM17 74v7l19 9 67-18v-7M20 60l67-17 17 9-68 17zM20 60v7l16 9 68-17v-7M19 46l67-17 17 8-68 17zM19 46v7l16 9 68-17v-8\"/><path d=\"M49 47l9-2v13l-5-2-4 4z\" fill=\"#ca8647\" stroke=\"none\"/>"
 }
];

const shelves = [
 [
  "大学英语",
  "四级与六级考试词汇。",
  [
   0,
   1
  ],
  "#548267"
 ],
 [
  "英语专业",
  "专业四级与专业八级考试词汇。",
  [
   3,
   4
  ],
  "#83749a"
 ],
 [
  "考研英语",
  "按备考计划积累考研英语词汇。",
  [
   2
  ],
  "#a67549"
 ],
 [
  "专项词书",
  "按所选版本的词表顺序背诵。",
  [
   5,
   6
  ],
  "#9a6358"
 ]
];

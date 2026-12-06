const StudySchedule = {
 reviewInterval(previous, marked) {
  return marked ? 0 : Math.min(90, Math.max(1, (previous || 0) * 2));
 }
};

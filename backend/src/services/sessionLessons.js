const idOf = value => String(value?._id || value || '');

// A plan entry has `lesson`; a teaching session has `actualLesson` or `plannedLesson`.
// Both keep any further lessons of the same slot in `extraLessons`.
function lessonIdsOf(item) {
  const main = item?.actualLesson || item?.plannedLesson || item?.lesson;
  return [...new Set([main, ...(item?.extraLessons || [])].map(idOf).filter(Boolean))];
}

const lessonTitles = lessons => lessons.map(lesson => lesson?.title).filter(Boolean).join(' + ');

// { classId: { lessonOrExamId: 'completed' | 'partial' } }
function teachingProgress(sessions) {
  const progress = {};
  for (const session of sessions) {
    if (!['completed', 'partial'].includes(session.status)) continue;
    const taught = progress[idOf(session.class)] ||= {};
    for (const id of [...lessonIdsOf(session), idOf(session.plannedExam)].filter(Boolean)) {
      if (taught[id] !== 'completed') taught[id] = session.status;
    }
  }
  return progress;
}

module.exports = { lessonIdsOf, lessonTitles, teachingProgress };

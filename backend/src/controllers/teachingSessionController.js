const TeachingSession = require('../models/TeachingSession');
const WeeklyTeachingPlan = require('../models/WeeklyTeachingPlan');
const Class = require('../models/Class');
const Lesson = require('../models/Lesson');
const Homework = require('../models/Homework');
const Exam = require('../models/Exam');
const crypto = require('crypto');
const { isValidObjectId } = require('mongoose');
const { sessionDayRange } = require('../services/teachingSessionDates');
const { planDateKeys, findClassTeachingPlans, findWeeklyPlanEntry } = require('../services/weeklyPlanLessons');
const { lessonIdsOf, teachingProgress } = require('../services/sessionLessons');
const { homeworkOptions } = require('../services/sessionHomework');
const { writeTeachingSummary } = require('../services/teachingSummary');

function lessonIdOf(session) {
  return session?.actualLesson?._id || session?.actualLesson || session?.plannedLesson?._id || session?.plannedLesson;
}

function lessonSessionFilter(classId, lessonId, excludeId) {
  const filter = {
    class: classId,
    $or: [{ actualLesson: lessonId }, { plannedLesson: lessonId }],
  };
  if (excludeId) filter._id = { $ne: excludeId };
  return filter;
}

function populateTeachingSession(query) {
  return query
    .populate('class', 'name')
    .populate('plannedLesson', 'title order course')
    .populate('plannedExam', 'title')
    .populate('actualLesson', 'title order course')
    .populate('extraLessons', 'title order course')
    .populate('previousSession', 'date status summary')
    .populate('homeworks', 'title dueDate pdfAttachments')
    .populate('exams', 'title pdfAttachments')
    .populate('nextRecommendation.lesson', 'title order course');
}

async function findCurrentSession(classId, lessonId, date, startTime) {
  if (!classId || !lessonId) return null;
  return TeachingSession.findOne({ ...lessonSessionFilter(classId, lessonId), date: sessionDayRange(date), ...(startTime ? { startTime } : {}) }).sort({ updatedAt: -1, createdAt: -1 });
}

async function ensureHomeworkPrintShare(homework) {
  let shouldSave = false;
  if (!homework?.printShareToken || homework.$isDefault?.('printShareToken')) {
    homework.printShareToken = crypto.randomBytes(18).toString('hex');
    shouldSave = true;
  }
  if (homework.printShareEnabled === undefined || homework.$isDefault?.('printShareEnabled')) {
    homework.printShareEnabled = true;
    shouldSave = true;
  }
  if (shouldSave || homework.isModified?.('printShareToken') || homework.isModified?.('printShareEnabled')) await homework.save();
  const obj = homework.toObject ? homework.toObject() : homework;
  return {
    ...obj,
    parentPrintUrl: obj.printShareToken && obj.printShareEnabled !== false ? `/print/homework/${obj.printShareToken}` : '',
  };
}

function buildPrintablePdfs({ homeworks, manualPdfs }) {
  const items = [];

  (homeworks || []).forEach((homework) => {
    (homework.pdfAttachments || []).forEach((pdf) => {
      if (pdf?.url) {
        items.push({
          ...(pdf.toObject?.() || pdf),
          sourceType: 'homework',
          sourceId: homework._id,
          parentPrintUrl: homework.parentPrintUrl,
        });
      }
    });
  });
  (manualPdfs || []).forEach((pdf) => {
    if (pdf?.url) items.push({ ...pdf, sourceType: pdf.sourceType || 'manual' });
  });

  return items;
}

function examPackageToHomeworkText(paper) {
  if (!paper) return '';
  const hasQuestions = Boolean(
    (paper.questions?.multipleChoice || []).length ||
    (paper.questions?.essay || []).length
  );
  if (!hasQuestions) return '';
  const mc = (paper.questions?.multipleChoice || []).map((q, index) => {
    const options = ['A', 'B', 'C', 'D'].map((key) => `${key}. ${q.options?.[key] || ''}`).join('\n');
    return `Câu ${q.number || index + 1}. ${q.question || ''}\n${options}`;
  });
  const essay = (paper.questions?.essay || []).map((q, index) => `Bài ${index + 1}. ${q.question || ''}`);
  return [
    paper.title || '',
    mc.length ? `I. Phần trắc nghiệm\n${mc.join('\n\n')}` : '',
    essay.length ? `II. Phần tự luận\n${essay.join('\n\n')}` : '',
  ].filter(Boolean).join('\n\n');
}

function examPackageToAnswerKey(paper) {
  if (!paper) return '';
  const mc = (paper.questions?.multipleChoice || []).map((q, index) => {
    const explanation = q.explanation ? ` - ${q.explanation}` : '';
    return `Câu ${q.number || index + 1}: ${q.answer || ''}${explanation}`;
  });
  const essay = (paper.questions?.essay || []).map((q, index) => `Bài ${index + 1}: ${q.solution || ''}`);
  return [...mc, ...essay].filter(Boolean).join('\n');
}

function examMaxScore(exam) {
  if (exam?.examPackage?.totals?.totalPoints) return Number(exam.examPackage.totals.totalPoints) || 10;
  const levelsTotal = (exam?.levels || []).reduce((sum, level) => sum + (Number(level.totalPoints) || 0), 0);
  return levelsTotal || 10;
}

function examDueDateForClass(exam, classId) {
  const schedule = (exam?.classSchedules || []).find((item) => {
    const scheduleClassId = item.class?._id || item.class;
    return String(scheduleClassId) === String(classId);
  });
  return schedule?.endDate || undefined;
}

async function syncHomeworksFromClassLessonExams({ exams, classId, lessonId, createdBy }) {
  if (!classId || !lessonId || !createdBy || !exams?.length) return;

  await Promise.all(exams.map(async (exam) => {
    const payload = {
      title: exam.title,
      description: examPackageToHomeworkText(exam.examPackage) || exam.content || exam.title,
      lesson: lessonId,
      sourceExam: exam._id,
      examPackage: exam.examPackage || null,
      pdfAttachments: exam.pdfAttachments || [],
      answerKey: examPackageToAnswerKey(exam.examPackage) || exam.solutionContent || '',
      maxScore: examMaxScore(exam),
      dueDate: examDueDateForClass(exam, classId),
      isPublished: true,
    };

    const existing = await Homework.findOne({ class: classId, lesson: lessonId, sourceExam: exam._id });
    if (existing) {
      Object.assign(existing, payload);
      await existing.save();
      return;
    }

    await Homework.create({
      ...payload,
      class: classId,
      createdBy,
    });
  }));
}

async function findPreviousSession(classId, beforeDate) {
  return TeachingSession.findOne({
    class: classId,
    date: { $lt: beforeDate || new Date() },
  })
    .populate('plannedLesson', 'title order course')
    .populate('actualLesson', 'title order course')
    .populate('homeworks', 'title dueDate pdfAttachments')
    .populate('exams', 'title pdfAttachments')
    .sort({ date: -1, createdAt: -1 });
}

async function findNextLessonForClass(classId, afterLessonId) {
  const cls = await Class.findById(classId).populate('courses', '_id title');
  if (!cls) return null;

  const courseIds = (cls.courses || []).map((course) => course._id || course);
  if (!courseIds.length) return null;

  const completedSessions = await TeachingSession.find({
    class: classId,
    status: { $in: ['completed', 'skipped'] },
  }).select('actualLesson plannedLesson extraLessons');
  const completedLessonIds = new Set(
    completedSessions.flatMap(lessonIdsOf)
  );

  const afterLesson = afterLessonId ? await Lesson.findById(afterLessonId).select('order course') : null;
  const filter = { course: { $in: courseIds }, isPublished: true };
  if (afterLesson?.course) {
    filter.course = afterLesson.course;
    filter.order = { $gt: afterLesson.order || 0 };
  }

  const candidates = await Lesson.find(filter).sort({ course: 1, order: 1, createdAt: 1 }).limit(30);
  return candidates.find((lesson) => !completedLessonIds.has(lesson._id.toString())) || candidates[0] || null;
}

async function markLessonOpenForClass(classId, lessonId) {
  if (!classId || !lessonId) return;
  const cls = await Class.findById(classId);
  if (!cls) return;

  const lessonIdText = lessonId.toString();
  let idx = cls.lessonVisibility.findIndex((item) => item.lesson.toString() === lessonIdText);
  if (idx < 0) {
    cls.lessonVisibility.push({ lesson: lessonId, isVisible: true, autoOpenAt: null });
    idx = cls.lessonVisibility.length - 1;
  } else {
    cls.lessonVisibility[idx].isVisible = true;
  }
  cls.markModified('lessonVisibility');
  await cls.save();
}

async function loadLessonMaterials({ lessonId, classId, createdBy }) {
  if (!lessonId) return { lesson: null, homeworks: [], exams: [] };

  const [lesson, exams] = await Promise.all([
    Lesson.findById(lessonId).populate('course', 'title'),
    Exam.find({
      lesson: lessonId,
      ...(classId ? { 'classSchedules.class': classId } : {}),
    })
      .populate('createdBy', '_id')
      .populate('classSchedules.class', 'name')
      .sort({ createdAt: -1 }),
  ]);

  await syncHomeworksFromClassLessonExams({ exams, classId, lessonId, createdBy });

  const homeworks = await Homework.find({ lesson: lessonId, ...(classId ? { class: classId } : {}) })
    .populate('class', 'name')
    .populate('sourceExam', 'title')
    .sort({ createdAt: -1 });

  const normalizedHomeworks = [];
  for (const homework of homeworks) {
    normalizedHomeworks.push(await ensureHomeworkPrintShare(homework));
  }

  return { lesson, homeworks: normalizedHomeworks, exams };
}

// Gộp bài tập và đề của mọi bài học trong buổi; bài đầu tiên là bài chính.
async function loadSessionMaterials({ lessonIds, classId, createdBy }) {
  const [main, ...extras] = await Promise.all((lessonIds.length ? lessonIds : [null])
    .map(lessonId => loadLessonMaterials({ lessonId, classId, createdBy })));
  return {
    lesson: main.lesson,
    extraLessons: extras.map(item => item.lesson).filter(Boolean),
    homeworks: [main, ...extras].flatMap(item => item.homeworks),
    exams: [main, ...extras].flatMap(item => item.exams),
  };
}

// GET /api/teaching-sessions/lesson-progress - bài đã dạy của từng lớp
const getLessonProgress = async (req, res) => {
  try {
    const sessions = await TeachingSession.find({ status: { $in: ['completed', 'partial'] } })
      .select('class status actualLesson plannedLesson extraLessons plannedExam').lean();
    res.json(teachingProgress(sessions));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getTeachingSessions = async (req, res) => {
  try {
    const filter = {};
    if (req.query.classId) filter.class = req.query.classId;
    if (req.query.lessonId) {
      filter.$or = [{ plannedLesson: req.query.lessonId }, { actualLesson: req.query.lessonId }, { extraLessons: req.query.lessonId }];
    }

    const sessions = await populateTeachingSession(TeachingSession.find(filter))
      .sort({ date: -1, createdAt: -1 });
    if (filter.class && req.query.includeHolidays === 'true') {
      const plans = await WeeklyTeachingPlan.find({
        entries: { $elemMatch: { class: filter.class, isHoliday: true } },
      }).select('entries.class entries.isHoliday entries.date entries.startTime').lean();
      const holidays = plans.flatMap(plan => plan.entries
        .filter(entry => entry.isHoliday && String(entry.class) === filter.class)
        .map(({ date, startTime }) => ({ date, startTime })));
      return res.json({ sessions, holidays });
    }
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getTeachingSessionById = async (req, res) => {
  try {
    const session = await TeachingSession.findById(req.params.id)
      .populate('class', 'name')
      .populate('plannedLesson', 'title content order course pdfAttachments')
      .populate('plannedExam', 'title')
      .populate('actualLesson', 'title content order course pdfAttachments')
      .populate('extraLessons', 'title order course')
      .populate('previousSession')
      .populate('homeworks')
      .populate('exams')
      .populate('nextRecommendation.lesson', 'title order course');
    if (!session) return res.status(404).json({ message: 'Không tìm thấy buổi dạy' });
    res.json(session);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getTeachingPlanner = async (req, res) => {
  try {
    const { classId, lessonId, date, startTime, sessionId } = req.query;
    if (!classId) return res.status(400).json({ message: 'Thiếu classId' });

    const sessionDate = date ? new Date(date) : new Date();
    const day = sessionDayRange(sessionDate);
    const { calendarEntry, previousPlan, slots } = await findClassTeachingPlans(classId, sessionDate, startTime);
    const slotTime = startTime || calendarEntry?.startTime;
    const sessionFilter = { class: classId, date: day };
    if (sessionId) sessionFilter._id = sessionId;
    else if (slotTime) sessionFilter.startTime = slotTime;
    else if (lessonId) Object.assign(sessionFilter, lessonSessionFilter(classId, lessonId));

    const [scheduledSession, previousSession] = await Promise.all([
      TeachingSession.findOne(sessionFilter).sort({ startTime: 1, createdAt: -1 }),
      findPreviousSession(classId, day.$gte),
    ]);
    const recordedLessonId = lessonIdOf(scheduledSession);
    const useRecordedContent = scheduledSession && (sessionId || scheduledSession.status !== 'planned');
    const recordedExamId = scheduledSession?.plannedExam;
    const plannerExamId = calendarEntry?.isHoliday ? null
      : useRecordedContent || !calendarEntry ? recordedExamId : calendarEntry.exam;
    const plannerLessonId = calendarEntry?.isHoliday || plannerExamId ? null
      : useRecordedContent ? recordedLessonId
        : calendarEntry?.lesson || recordedLessonId || (!calendarEntry ? lessonId : null);
    const extraLessons = (useRecordedContent || !calendarEntry ? scheduledSession : calendarEntry)?.extraLessons || [];
    const plannerLessonIds = plannerLessonId ? lessonIdsOf({ lesson: plannerLessonId, extraLessons }) : [];
    const matchingSession = scheduledSession && String(recordedLessonId || '') === String(plannerLessonId || '')
      && String(recordedExamId || '') === String(plannerExamId || '') ? scheduledSession : null;
    const [materials, populatedCurrentSession, exam] = await Promise.all([
      loadSessionMaterials({ lessonIds: plannerLessonIds, classId, createdBy: req.user._id }),
      matchingSession ? populateTeachingSession(TeachingSession.findById(matchingSession._id)) : null,
      plannerExamId ? Exam.findById(plannerExamId).select('title') : null,
    ]);

    res.json({
      previousSession,
      currentSession: populatedCurrentSession,
      lesson: materials.lesson,
      extraLessons: materials.extraLessons,
      exam,
      calendarEntry,
      previousPlan,
      slots,
      homeworks: materials.homeworks,
      exams: materials.exams,
      printablePdfs: buildPrintablePdfs({
        homeworks: materials.homeworks,
      }),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const createTeachingSession = async (req, res) => {
  try {
    const data = { ...req.body, createdBy: req.user._id };
    if (!data.class || !data.date) return res.status(400).json({ message: 'Thiếu lớp hoặc ngày dạy' });
    sessionDayRange(data.date);

    if (!data.previousSession) {
      const previous = await findPreviousSession(data.class, new Date(data.date));
      if (previous) data.previousSession = previous._id;
    }

    const lessonId = data.actualLesson || data.plannedLesson;
    if (lessonId && data.startTime && data.extraLessons === undefined) {
      const slot = await findWeeklyPlanEntry(data.class, data.date, data.startTime);
      if (slot && String(slot.lesson || '') === String(lessonId)) data.extraLessons = slot.extraLessons || [];
    }
    const materials = await loadSessionMaterials({ lessonIds: lessonIdsOf(data), classId: data.class, createdBy: req.user._id });
    data.printablePdfs = buildPrintablePdfs({
      homeworks: materials.homeworks,
      manualPdfs: data.printablePdfs,
    });

    if (!lessonId && data.startTime) {
      const slot = await findWeeklyPlanEntry(data.class, data.date, data.startTime);
      if (slot && !slot.isHoliday && !slot.lesson && !slot.exam && slot.topic?.trim()) {
        data.weeklyPlanKey = [planDateKeys(data.date).weekStart, data.class, slot.date, slot.startTime].join(':');
        data.endTime = slot.endTime;
        data.planningNote = slot.note;
      }
    }

    if (lessonId && !data.nextRecommendation?.lesson) {
      if (['partial', 'rescheduled'].includes(data.status) && lessonId) {
        data.nextRecommendation = {
          lesson: lessonId,
          note: 'Buổi sau nên học tiếp phần còn lại trước khi sang bài mới.',
        };
      } else {
        const nextLesson = await findNextLessonForClass(data.class, lessonId);
        if (nextLesson) {
          data.nextRecommendation = {
            lesson: nextLesson._id,
            note: 'Gợi ý bài kế tiếp theo tiến độ lớp.',
          };
        }
      }
    }

    let session = await findCurrentSession(data.class, lessonId, data.date, data.startTime);
    const statusCode = session ? 200 : 201;
    if (session) {
      Object.assign(session, data);
      await session.save();
    } else {
      session = await TeachingSession.create(data);
    }

    if (['completed', 'partial'].includes(data.status)) {
      for (const id of lessonIdsOf(session)) await markLessonOpenForClass(data.class, id);
    }
    const populated = await populateTeachingSession(TeachingSession.findById(session._id));

    res.status(statusCode).json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const updateTeachingSession = async (req, res) => {
  try {
    const existing = await TeachingSession.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Không tìm thấy buổi dạy' });

    const data = { ...req.body };
    if (data.status && data.status !== existing.status) {
      data.holdCompletion = data.status === 'planned';
      if (data.status === 'completed' && !existing.actualLesson && !data.actualLesson && existing.plannedLesson) {
        data.actualLesson = existing.plannedLesson;
      }
    }
    const classId = data.class || existing.class;
    const lessonId = data.actualLesson || data.plannedLesson || existing.actualLesson || existing.plannedLesson;

    if ('actualLesson' in req.body || 'plannedLesson' in data || 'homeworks' in data || 'exams' in data) {
      const lessonIds = lessonIdsOf({ lesson: lessonId, extraLessons: data.extraLessons || existing.extraLessons });
      const materials = await loadSessionMaterials({ lessonIds, classId, createdBy: req.user._id });
      data.printablePdfs = buildPrintablePdfs({
        homeworks: materials.homeworks,
        manualPdfs: data.printablePdfs || existing.printablePdfs,
      });
    }

    const session = await TeachingSession.findOneAndUpdate({ _id: req.params.id, ...(req.expectedStatus ? { status: req.expectedStatus } : {}), ...(req.expectedUpdatedAt ? { updatedAt: new Date(req.expectedUpdatedAt) } : {}) }, data, { new: true, runValidators: true })
      .populate('class', 'name')
      .populate('plannedLesson', 'title order course')
      .populate('plannedExam', 'title')
      .populate('actualLesson', 'title order course')
      .populate('extraLessons', 'title order course')
      .populate('previousSession', 'date status summary')
      .populate('homeworks', 'title dueDate pdfAttachments')
      .populate('exams', 'title pdfAttachments')
      .populate('nextRecommendation.lesson', 'title order course');

    if (!session) return res.status(409).json({ message: 'Buổi dạy đã được cập nhật. Mở lại để xem trạng thái mới.' });
    if (['completed', 'partial'].includes(session.status)) {
      for (const id of lessonIdsOf(session)) await markLessonOpenForClass(session.class?._id || session.class, id);
    }

    res.json(session);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

const deleteTeachingSession = async (req, res) => {
  try {
    await TeachingSession.findByIdAndDelete(req.params.id);
    res.json({ message: 'Đã xóa buổi dạy' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/teaching-sessions/homework-options?courses=id,id - BTVN để chọn trong kế hoạch tuần
const getHomeworkOptions = async (req, res) => {
  try {
    const courses = String(req.query.courses || '').split(',').filter(Boolean);
    if (!courses.every(id => isValidObjectId(id))) return res.status(400).json({ message: 'Mã khóa học không hợp lệ' });
    res.json(await homeworkOptions(courses));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const generateParentSummary = async (req, res) => {
  try {
    const { lessonId, lessonIds = lessonId ? [lessonId] : [], examId, classId, date, startTime, baseUrl } = req.body;
    if (!classId || !date) return res.status(400).json({ message: 'Thiếu lớp hoặc ngày dạy' });
    const plan = startTime ? await findWeeklyPlanEntry(classId, date, startTime) : null;
    if (plan?.isHoliday) return res.status(400).json({ message: 'Buổi này được đánh dấu nghỉ trong kế hoạch tuần.' });

    const summary = await writeTeachingSummary({
      classId, date, startTime, lessonIds: lessonIds.map(String), examId, plan, baseUrl: baseUrl || process.env.CLIENT_URL,
    });
    if (!summary) return res.status(404).json({ message: 'Không tìm thấy lớp hoặc nội dung buổi học' });
    res.json({ summary });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

module.exports = {
  getHomeworkOptions,
  getLessonProgress,
  getTeachingSessions,
  getTeachingSessionById,
  getTeachingPlanner,
  generateParentSummary,
  createTeachingSession,
  updateTeachingSession,
  deleteTeachingSession,
};

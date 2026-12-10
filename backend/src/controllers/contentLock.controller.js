const ContentLock = require("../models/ContentLock");
const COURSE_CATALOG = require("../data/courses");
const { assessments } = require("../data/assessments");
const asyncHandler = require("../utils/asyncHandler");
const { getLockForCourse } = require("../utils/contentLocks");

const assessmentTitleByCourseId = Object.fromEntries(
  assessments.map((assessment) => [assessment.courseId, assessment.title])
);

const assessmentByCourseId = Object.fromEntries(
  assessments.map((assessment) => [assessment.courseId, assessment])
);

const courseById = new Map(COURSE_CATALOG.map((course) => [course.id, course]));

// Courses appear with a course-level lock plus, when available, an
// assessment lock. Assessments that are not tied to a course (for example the
// end-of-year overall assessment) are listed as assessment-only items.
const lockableItems = [
  ...COURSE_CATALOG.map((course) => ({
    id: course.id,
    title: course.title,
    category: course.category,
    kind: "course",
  })),
  ...assessments
    .filter((assessment) => !courseById.has(assessment.courseId))
    .map((assessment) => ({
      id: assessment.courseId,
      title: assessment.title,
      category: assessment.category || "Assessment",
      kind: "assessment",
    })),
];

const lockableIds = lockableItems.map((item) => item.id);

const toLockResponse = (item, lock = {}) => {
  const hasCourse = item.kind === "course";
  const hasAssessment = hasCourse
    ? Boolean(assessmentTitleByCourseId[item.id])
    : Boolean(assessmentByCourseId[item.id]);

  return {
    courseId: item.id,
    courseTitle: item.title,
    category: item.category,
    hasCourse,
    hasAssessment,
    assessmentTitle: hasAssessment
      ? assessmentTitleByCourseId[item.id] || item.title
      : null,
    courseLocked: hasCourse ? Boolean(lock.courseLocked) : false,
    assessmentLocked: Boolean(lock.assessmentLocked),
    updatedAt: lock.updatedAt || null,
  };
};

const listContentLocks = asyncHandler(async (req, res) => {
  const locks = await ContentLock.find({
    courseId: { $in: lockableIds },
  }).lean();

  const lockByCourseId = Object.fromEntries(
    locks.map((lock) => [lock.courseId, lock])
  );

  res.json({
    locks: lockableItems.map((item) =>
      toLockResponse(item, lockByCourseId[item.id])
    ),
  });
});

const getContentLock = asyncHandler(async (req, res) => {
  const item = lockableItems.find((entry) => entry.id === req.params.courseId);

  if (!item) {
    res.status(404);
    throw new Error("Course not found");
  }

  const lock = await getLockForCourse(item.id);
  const record = await ContentLock.findOne({ courseId: item.id }).lean();

  res.json({
    lock: toLockResponse(item, {
      ...lock,
      updatedAt: record?.updatedAt,
    }),
  });
});

const updateContentLock = asyncHandler(async (req, res) => {
  const item = lockableItems.find((entry) => entry.id === req.params.courseId);

  if (!item) {
    res.status(404);
    throw new Error("Course not found");
  }

  const isCourse = item.kind === "course";
  const { courseLocked, assessmentLocked } = req.body;
  const updates = { updatedBy: req.user._id };

  if (typeof courseLocked === "boolean") {
    if (!isCourse) {
      res.status(400);
      throw new Error("This assessment is not attached to a course");
    }
    updates.courseLocked = courseLocked;
  }

  if (typeof assessmentLocked === "boolean") {
    if (!toLockResponse(item).hasAssessment && assessmentLocked) {
      res.status(400);
      throw new Error("This course does not have an assessment");
    }
    updates.assessmentLocked = assessmentLocked;
  }

  if (
    typeof courseLocked !== "boolean" &&
    typeof assessmentLocked !== "boolean"
  ) {
    res.status(400);
    throw new Error("Provide courseLocked and/or assessmentLocked");
  }

  const lock = await ContentLock.findOneAndUpdate(
    { courseId: item.id },
    { $set: updates, $setOnInsert: { courseId: item.id } },
    { returnDocument: "after", upsert: true, runValidators: true }
  );

  res.json({
    lock: toLockResponse(item, lock),
  });
});

module.exports = {
  getContentLock,
  listContentLocks,
  updateContentLock,
};

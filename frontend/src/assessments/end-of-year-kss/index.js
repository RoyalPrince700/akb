import questions from "./questions";

export default {
  courseId: "end-of-year-kss",
  title: "End of the Year KSS Assessment",
  description:
    "A year-end knowledge check covering building a culture of accountability at work, consultative selling, digital transformation, solution selling and Project ADVANCE. Four medium and hard questions per topic, 1 mark for each correct answer.",
  category: "Year-End Assessment",
  totalQuestions: questions.length,
  pointsPerQuestion: 1,
  passMark: 14,
  timeLimitMinutes: 10,
  questions,
};

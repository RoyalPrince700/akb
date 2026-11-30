import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("akb_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export const loginUser = async (credentials) => {
  const response = await api.post("/auth/login", credentials);
  return response.data;
};

export const registerUser = async (userData) => {
  const response = await api.post("/auth/register", userData);
  return response.data;
};

export const getProfile = async () => {
  const response = await api.get("/auth/profile");
  return response.data;
};

export const updateProfile = async (profileData) => {
  const response = await api.put("/auth/profile", profileData);
  return response.data;
};

export const changePassword = async (passwordData) => {
  const response = await api.put("/auth/password", passwordData);
  return response.data;
};

export const forgotPassword = async (email) => {
  const response = await api.post("/auth/forgot-password", { email });
  return response.data;
};

export const verifyResetToken = async (token) => {
  const response = await api.get(`/auth/reset-password/${token}`);
  return response.data;
};

export const resetPassword = async (token, password) => {
  const response = await api.post("/auth/reset-password", { token, password });
  return response.data;
};

export const listStaff = async (params = {}) => {
  const response = await api.get("/staff", { params });
  return response.data;
};

/** Filtered staff list for HR Excel (not paginated). */
export const exportStaffList = async (params = {}) => {
  const response = await api.get("/staff/export", { params });
  return response.data;
};

export const getStaffMember = async (id) => {
  const response = await api.get(`/staff/${id}`);
  return response.data;
};

export const createStaffMember = async (staffData) => {
  const response = await api.post("/staff", staffData);
  return response.data;
};

export const updateStaffMember = async (id, staffData) => {
  const response = await api.put(`/staff/${id}`, staffData);
  return response.data;
};

export const updateStaffStatus = async (id, isActive) => {
  const response = await api.patch(`/staff/${id}/status`, { isActive });
  return response.data;
};

export const deleteStaffMember = async (id) => {
  const response = await api.delete(`/staff/${id}`);
  return response.data;
};

export const enrollStaffFace = async (id, formData) => {
  const response = await api.post(`/staff/${id}/face`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
};

export const clearStaffFace = async (id) => {
  const response = await api.delete(`/staff/${id}/face`);
  return response.data;
};

export const listEnrolledFaces = async () => {
  const response = await api.get("/attendance/enrolled-faces");
  return response.data;
};

export const listTodayAttendance = async () => {
  const response = await api.get("/attendance/today");
  return response.data;
};

/**
 * Punch attendance. Server sets timestamp; any client time is ignored.
 * Default type "auto": server chooses check-in (first of day) or check-out (second).
 */
export const markAttendancePunch = async ({
  type = "auto",
  userId,
  staffId,
  matchConfidence,
  snapshotBlob,
}) => {
  const formData = new FormData();
  formData.append("type", type);
  if (userId) formData.append("userId", userId);
  if (staffId) formData.append("staffId", staffId);
  if (matchConfidence !== undefined && matchConfidence !== null) {
    formData.append("matchConfidence", String(matchConfidence));
  }
  if (snapshotBlob) {
    formData.append("snapshot", snapshotBlob, "capture.jpg");
  }

  const response = await api.post("/attendance/punch", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
};

export const listAttendanceRecords = async (params = {}) => {
  const response = await api.get("/attendance", { params });
  return response.data;
};

export const getAttendanceSummary = async (params = {}) => {
  const response = await api.get("/attendance/summary", { params });
  return response.data;
};

/** Monthly / ranged attendance export payload (HR builds Excel client-side). */
export const exportAttendanceRecords = async (params = {}) => {
  const response = await api.get("/attendance/export", { params });
  return response.data;
};

// --- KSS Attendance (Knowledge Sharing Session; separate from facial attendance) ---

export const createKssSession = async (payload) => {
  const response = await api.post("/kss-attendance", payload);
  return response.data;
};

export const listKssSessions = async (params = {}) => {
  const response = await api.get("/kss-attendance", { params });
  return response.data;
};

export const getKssSession = async (id) => {
  const response = await api.get(`/kss-attendance/${id}`);
  return response.data;
};

export const updateKssSession = async (id, payload) => {
  const response = await api.patch(`/kss-attendance/${id}`, payload);
  return response.data;
};

export const previewKssAttendanceMark = async (token) => {
  const response = await api.get(`/kss-attendance/mark/${token}`);
  return response.data;
};

export const markKssAttendance = async (token) => {
  const response = await api.post(`/kss-attendance/mark/${token}`);
  return response.data;
};

// --- Anonymous Messages (HR shareable feedback links; no submitter identity) ---

export const createAnonymousMessageSession = async (payload) => {
  const response = await api.post("/anonymous-messages", payload);
  return response.data;
};

export const listAnonymousMessageSessions = async (params = {}) => {
  const response = await api.get("/anonymous-messages", { params });
  return response.data;
};

export const getAnonymousMessageSession = async (id) => {
  const response = await api.get(`/anonymous-messages/${id}`);
  return response.data;
};

export const updateAnonymousMessageSession = async (id, payload) => {
  const response = await api.patch(`/anonymous-messages/${id}`, payload);
  return response.data;
};

export const previewAnonymousMessage = async (token) => {
  const response = await api.get(`/anonymous-messages/public/${token}`);
  return response.data;
};

export const submitAnonymousMessage = async (token, payload) => {
  const response = await api.post(`/anonymous-messages/public/${token}`, payload);
  return response.data;
};

export const listAssessments = async () => {
  const response = await api.get("/assessments");
  return response.data;
};

export const submitAssessment = async (courseId, answers) => {
  const response = await api.post(`/assessments/${courseId}/submit`, {
    answers,
  });
  return response.data;
};

export const listPublishedHrAssessments = async () => {
  const response = await api.get("/hr-assessments/published");
  return response.data;
};

export const listHrAssessments = async () => {
  const response = await api.get("/hr-assessments");
  return response.data;
};

export const createHrAssessment = async (payload) => {
  const response = await api.post("/hr-assessments", payload);
  return response.data;
};

export const updateHrAssessment = async (id, payload) => {
  const response = await api.patch(`/hr-assessments/${id}`, payload);
  return response.data;
};

export const publishHrAssessment = async (id, payload) => {
  const response = await api.post(`/hr-assessments/${id}/publish`, payload);
  return response.data;
};

export const setHrAssessmentAccess = async (id, payload) => {
  const response = await api.patch(`/hr-assessments/${id}/access`, payload);
  return response.data;
};

export const deleteHrAssessment = async (id) => {
  const response = await api.delete(`/hr-assessments/${id}`);
  return response.data;
};

export const getHrAssessmentForTake = async (id) => {
  const response = await api.get(`/hr-assessments/take/${id}`);
  return response.data;
};

export const listContentLocks = async () => {
  const response = await api.get("/content-locks");
  return response.data;
};

export const getContentLock = async (courseId) => {
  const response = await api.get(`/content-locks/${courseId}`);
  return response.data;
};

export const updateContentLock = async (courseId, payload) => {
  const response = await api.patch(`/content-locks/${courseId}`, payload);
  return response.data;
};

export const listMyResults = async () => {
  const response = await api.get("/results/me");
  return response.data;
};

export const listAllResults = async () => {
  const response = await api.get("/results");
  return response.data;
};

export const listStaffResults = async (staffId) => {
  const response = await api.get(`/results/staff/${staffId}`);
  return response.data;
};

export const deleteResult = async (resultId) => {
  const response = await api.delete(`/results/${resultId}`);
  return response.data;
};

export const listPublishedMaterials = async () => {
  const response = await api.get("/materials/published");
  return response.data;
};

export const listMaterials = async (params = {}) => {
  const response = await api.get("/materials", { params });
  return response.data;
};

export const createMaterial = async (materialData) => {
  const response = await api.post("/materials", materialData);
  return response.data;
};

export const updateMaterial = async (id, materialData) => {
  const response = await api.put(`/materials/${id}`, materialData);
  return response.data;
};

export const deleteMaterial = async (id) => {
  const response = await api.delete(`/materials/${id}`);
  return response.data;
};

export const getMyProgressSummary = async () => {
  const response = await api.get("/progress/me/summary");
  return response.data;
};

export const getCourseProgress = async (courseId) => {
  const response = await api.get(`/progress/${courseId}`);
  return response.data;
};

export const completeChapter = async (courseId, chapterId) => {
  const response = await api.post(
    `/progress/${courseId}/chapters/${chapterId}/complete`
  );
  return response.data;
};

export const getGemsLeaderboard = async () => {
  const response = await api.get("/progress/leaderboard");
  return response.data;
};

export const getStaffCourseCompletions = async () => {
  const response = await api.get("/progress/staff-completions");
  return response.data;
};

export const getCrmDashboardSummary = async (params = {}) => {
  const response = await api.get("/crm/dashboard-summary", { params });
  return response.data;
};

export const listCrmInteractions = async (params = {}) => {
  const response = await api.get("/crm/interactions", { params });
  return response.data;
};

export const getCrmInteraction = async (id) => {
  const response = await api.get(`/crm/interactions/${id}`);
  return response.data;
};

export const createCrmInteraction = async (payload) => {
  const response = await api.post("/crm/interactions", payload);
  return response.data;
};

export const updateCrmInteraction = async (id, payload) => {
  const response = await api.put(`/crm/interactions/${id}`, payload);
  return response.data;
};

export const deleteCrmInteraction = async (id) => {
  const response = await api.delete(`/crm/interactions/${id}`);
  return response.data;
};

export const listCrmSalesRecords = async (params = {}) => {
  const response = await api.get("/crm/sales-records", { params });
  return response.data;
};

export const createCrmSalesRecord = async (payload) => {
  const response = await api.post("/crm/sales-records", payload);
  return response.data;
};

export const updateCrmSalesRecord = async (id, payload) => {
  const response = await api.put(`/crm/sales-records/${id}`, payload);
  return response.data;
};

export const deleteCrmSalesRecord = async (id) => {
  const response = await api.delete(`/crm/sales-records/${id}`);
  return response.data;
};

export const listCrmSalesRecordLogs = async (params = {}) => {
  const response = await api.get("/crm/sales-record-logs", { params });
  return response.data;
};

export const listCrmCustomers = async (params = {}) => {
  const response = await api.get("/crm/customers", { params });
  return response.data;
};

export const lookupCrmCustomerByPhone = async (phoneNumber) => {
  const response = await api.get("/crm/customers/lookup", {
    params: { phoneNumber },
  });
  return response.data;
};

export const getCrmCustomerHistory = async (phoneNumber) => {
  const response = await api.get("/crm/customers/history", {
    params: { phoneNumber },
  });
  return response.data;
};

export const listSalesReps = async (params = {}) => {
  const response = await api.get("/crm/sales-reps", { params });
  return response.data;
};

export const createSalesRep = async (payload) => {
  const response = await api.post("/crm/sales-reps", payload);
  return response.data;
};

export const importSalesReps = async (salesReps) => {
  const response = await api.post("/crm/sales-reps/import", { salesReps });
  return response.data;
};

export const listSchools = async (params = {}) => {
  console.log("[api.listSchools] request", params);
  const response = await api.get("/crm/schools", {
    params: {
      ...params,
      _ts: Date.now(),
    },
    headers: {
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
  });
  console.log("[api.listSchools] response", {
    status: response.status,
    count: response.data?.schools?.length,
    total: response.data?.pagination?.total,
    hasBody: Boolean(response.data),
  });
  return response.data;
};

export const createSchool = async (payload) => {
  console.log("[api.createSchool] request", payload);
  const response = await api.post("/crm/schools", payload);
  console.log("[api.createSchool] response", {
    action: response.data?.action,
    schoolId: response.data?.school?._id,
    schoolName: response.data?.school?.schoolName,
  });
  return response.data;
};

export const listCountries = async (params = {}) => {
  const response = await api.get("/crm/countries", {
    params: {
      ...params,
      _ts: Date.now(),
    },
    headers: {
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
  });
  return response.data;
};

export const createCountry = async (payload) => {
  const response = await api.post("/crm/countries", payload);
  return response.data;
};

export const listBookshops = async (params = {}) => {
  const response = await api.get("/crm/bookshops", {
    params: {
      ...params,
      _ts: Date.now(),
    },
    headers: {
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
  });
  return response.data;
};

export const createBookshop = async (payload) => {
  const response = await api.post("/crm/bookshops", payload);
  return response.data;
};

export const listIndividuals = async (params = {}) => {
  const response = await api.get("/crm/individuals", {
    params: {
      ...params,
      _ts: Date.now(),
    },
    headers: {
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
    },
  });
  return response.data;
};

export const createIndividual = async (payload) => {
  const response = await api.post("/crm/individuals", payload);
  return response.data;
};

export const importSchools = async (schools) => {
  const response = await api.post("/crm/schools/import", { schools });
  return response.data;
};

export const updateSalesRep = async (id, payload) => {
  const response = await api.put(`/crm/sales-reps/${id}`, payload);
  return response.data;
};

export const deleteSalesRep = async (id) => {
  const response = await api.delete(`/crm/sales-reps/${id}`);
  return response.data;
};

export const listSurveyDispatches = async (params = {}) => {
  const response = await api.get("/crm/survey-dispatches", { params });
  return response.data;
};

export const listSurveyResponses = async (params = {}) => {
  const response = await api.get("/crm/survey-responses", { params });
  return response.data;
};

export const createSurveyDispatch = async (payload) => {
  const response = await api.post("/crm/survey-dispatches", payload);
  return response.data;
};

export const sendSurveyReminder = async (dispatchId, payload = {}) => {
  const response = await api.post(`/crm/survey-dispatches/${dispatchId}/reminder`, payload);
  return response.data;
};

export const getCrmReports = async (params = {}) => {
  const response = await api.get("/crm/reports", { params });
  return response.data;
};

export const getPublicSurvey = async (token) => {
  const response = await api.get(`/crm/public-surveys/${token}`);
  return response.data;
};

export const submitPublicSurvey = async (token, payload) => {
  const response = await api.post(`/crm/public-surveys/${token}/respond`, payload);
  return response.data;
};

export const getPaWorkspace = async () => {
  const response = await api.get("/project-advance/me");
  return response.data;
};

export const joinPaGroup = async (groupKey) => {
  const response = await api.post("/project-advance/join", { groupKey });
  return response.data;
};

export const leavePaGroup = async () => {
  const response = await api.post("/project-advance/leave");
  return response.data;
};

export const switchPaGroup = async (groupKey) => {
  const response = await api.post("/project-advance/switch", { groupKey });
  return response.data;
};

export const deletePaProgress = async (updateId) => {
  const response = await api.delete(`/project-advance/updates/${updateId}`);
  return response.data;
};

export const createPaProgress = async ({
  body,
  amount,
  salesByUserId,
  receiptFile,
} = {}) => {
  const formData = new FormData();
  formData.append("body", body || "");
  formData.append("amount", amount ?? "");
  if (salesByUserId) {
    formData.append("salesByUserId", salesByUserId);
  }

  if (receiptFile) {
    formData.append("receipt", receiptFile);
  }

  const response = await api.post("/project-advance/updates", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
};

export const reviewPaProgressReceipt = async (updateId, payload) => {
  const response = await api.post(
    `/project-advance/updates/${updateId}/review`,
    payload
  );
  return response.data;
};

export const getPaReceiptDesk = async () => {
  const response = await api.get("/project-advance/receipts");
  return response.data;
};

export const awardPaReceiptPoints = async (updateId, payload) => {
  const response = await api.post(
    `/project-advance/updates/${updateId}/points`,
    payload
  );
  return response.data;
};

export const getPaMonitor = async (params = {}) => {
  const response = await api.get("/project-advance/monitor", { params });
  return response.data;
};

export const assignPaGroupMember = async (groupId, payload) => {
  const response = await api.post(
    `/project-advance/groups/${groupId}/members`,
    payload
  );
  return response.data;
};

export const setPaGroupTeamLead = async (groupId, userId, payload) => {
  const response = await api.patch(
    `/project-advance/groups/${groupId}/members/${userId}/team-lead`,
    payload
  );
  return response.data;
};

export const removePaGroupMember = async (groupId, userId) => {
  const response = await api.delete(
    `/project-advance/groups/${groupId}/members/${userId}`
  );
  return response.data;
};

export const listTaskPeople = async () => {
  const response = await api.get("/tasks/directory");
  return response.data;
};

export const listTasks = async (params = {}) => {
  const response = await api.get("/tasks", { params });
  return response.data;
};

export const createTask = async (payload) => {
  const response = await api.post("/tasks", payload);
  return response.data;
};

export const updateTask = async (id, payload) => {
  const response = await api.patch(`/tasks/${id}`, payload);
  return response.data;
};

export const uploadTaskCompletionFile = async (taskId, file) => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post(`/tasks/${taskId}/completion-attachments`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
};

export const deleteTaskCompletionAttachment = async (taskId, attachmentId) => {
  const response = await api.delete(`/tasks/${taskId}/completion-attachments/${attachmentId}`);
  return response.data;
};

export const deleteTask = async (id) => {
  const response = await api.delete(`/tasks/${id}`);
  return response.data;
};

export const listTaskChat = async (taskId) => {
  const response = await api.get(`/tasks/${taskId}/chat`);
  return response.data;
};

export const sendTaskChatMessage = async (taskId, body, file, replyTo) => {
  if (file) {
    const formData = new FormData();
    formData.append("body", body || "");
    formData.append("file", file);
    if (replyTo) {
      formData.append("replyTo", JSON.stringify(replyTo));
    }
    const response = await api.post(`/tasks/${taskId}/chat`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
  }
  const response = await api.post(`/tasks/${taskId}/chat`, { body, replyTo });
  return response.data;
};

export const deleteTaskChatMessage = async (taskId, messageId) => {
  const response = await api.delete(`/tasks/${taskId}/chat/${messageId}`);
  return response.data;
};

export const listStaffConversations = async () => {
  const response = await api.get("/staff-chat/conversations");
  return response.data;
};

export const openStaffConversation = async (peerId) => {
  const response = await api.post("/staff-chat/conversations", { peerId });
  return response.data;
};

export const listStaffChatMessages = async (conversationId) => {
  const response = await api.get(`/staff-chat/conversations/${conversationId}/messages`);
  return response.data;
};

export const sendStaffChatMessage = async (conversationId, body, replyTo) => {
  const response = await api.post(`/staff-chat/conversations/${conversationId}/messages`, {
    body,
    replyTo,
  });
  return response.data;
};

export const deleteStaffChatMessage = async (conversationId, messageId) => {
  const response = await api.delete(
    `/staff-chat/conversations/${conversationId}/messages/${messageId}`
  );
  return response.data;
};

export const listDailyTodos = async (date) => {
  const response = await api.get("/tasks/todos", { params: { date } });
  return response.data;
};

export const createDailyTodo = async (payload) => {
  const response = await api.post("/tasks/todos", payload);
  return response.data;
};

export const updateDailyTodo = async (id, payload) => {
  const response = await api.patch(`/tasks/todos/${id}`, payload);
  return response.data;
};

export const deleteDailyTodo = async (id) => {
  const response = await api.delete(`/tasks/todos/${id}`);
  return response.data;
};

export const listNotifications = async () => {
  const response = await api.get("/notifications");
  return response.data;
};

export const getUnreadNotificationCount = async () => {
  const response = await api.get("/notifications/unread-count");
  return response.data;
};

export const markNotificationRead = async (id) => {
  const response = await api.patch(`/notifications/${id}/read`);
  return response.data;
};

export const markAllNotificationsRead = async () => {
  const response = await api.post("/notifications/read-all");
  return response.data;
};

export default api;

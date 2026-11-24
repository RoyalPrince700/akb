const express = require("express");

const {
  createInteraction,
  createSalesRecord,
  createSalesRep,
  createBookshop,
  createCountry,
  createIndividual,
  createSchool,
  createSurveyDispatch,
  deleteInteraction,
  deleteSalesRecord,
  deleteSalesRep,
  getCustomerHistory,
  getCustomerLookup,
  getDashboardSummary,
  getInteraction,
  getPublicSurvey,
  getReportsSummary,
  importSalesReps,
  importSchools,
  listCustomers,
  listInteractions,
  listSalesRecordAuditLogs,
  listSalesRecords,
  listSalesReps,
  listBookshops,
  listCountries,
  listIndividuals,
  listSchools,
  listSurveyDispatches,
  listSurveyResponses,
  sendSurveyReminder,
  submitPublicSurveyResponse,
  updateInteraction,
  updateSalesRecord,
  updateSalesRep,
} = require("../controllers/crm.controller");
const {
  authorizeCsrAdmin,
  authorizeCsrOrAdmin,
  protect,
} = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/public-surveys/:token", getPublicSurvey);
router.post("/public-surveys/:token/respond", submitPublicSurveyResponse);

router.use(protect);

router.get("/dashboard-summary", authorizeCsrOrAdmin, getDashboardSummary);
router.get("/reports", authorizeCsrOrAdmin, getReportsSummary);

router.get("/customers", authorizeCsrOrAdmin, listCustomers);
router.get("/customers/lookup", authorizeCsrOrAdmin, getCustomerLookup);
router.get("/customers/history", authorizeCsrOrAdmin, getCustomerHistory);

router.get("/interactions", authorizeCsrOrAdmin, listInteractions);
router.post("/interactions", authorizeCsrOrAdmin, createInteraction);
router.get("/interactions/:id", authorizeCsrOrAdmin, getInteraction);
router.put("/interactions/:id", authorizeCsrOrAdmin, updateInteraction);
router.delete("/interactions/:id", authorizeCsrAdmin, deleteInteraction);

router.get("/sales-records", authorizeCsrOrAdmin, listSalesRecords);
router.post("/sales-records", authorizeCsrOrAdmin, createSalesRecord);
router.put("/sales-records/:id", authorizeCsrAdmin, updateSalesRecord);
router.delete("/sales-records/:id", authorizeCsrAdmin, deleteSalesRecord);
router.get("/sales-record-logs", authorizeCsrAdmin, listSalesRecordAuditLogs);

router.get("/sales-reps", authorizeCsrOrAdmin, listSalesReps);
router.post("/sales-reps", authorizeCsrAdmin, createSalesRep);
router.post("/sales-reps/import", authorizeCsrAdmin, importSalesReps);
router.put("/sales-reps/:id", authorizeCsrAdmin, updateSalesRep);
router.delete("/sales-reps/:id", authorizeCsrAdmin, deleteSalesRep);

router.get("/bookshops", authorizeCsrOrAdmin, listBookshops);
router.post("/bookshops", authorizeCsrOrAdmin, createBookshop);
router.get("/countries", authorizeCsrOrAdmin, listCountries);
router.post("/countries", authorizeCsrOrAdmin, createCountry);
router.get("/individuals", authorizeCsrOrAdmin, listIndividuals);
router.post("/individuals", authorizeCsrOrAdmin, createIndividual);
router.get("/schools", authorizeCsrOrAdmin, listSchools);
router.post("/schools", authorizeCsrOrAdmin, createSchool);
router.post("/schools/import", authorizeCsrAdmin, importSchools);

router.get("/survey-dispatches", authorizeCsrOrAdmin, listSurveyDispatches);
router.post("/survey-dispatches", authorizeCsrOrAdmin, createSurveyDispatch);
router.post("/survey-dispatches/:id/reminder", authorizeCsrOrAdmin, sendSurveyReminder);
router.get("/survey-responses", authorizeCsrAdmin, listSurveyResponses);

module.exports = router;

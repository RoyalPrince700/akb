const crypto = require("crypto");
const mongoose = require("mongoose");

const CrmInteraction = require("../models/CrmInteraction");
const CrmSalesRecord = require("../models/CrmSalesRecord");
const CrmSalesRecordAuditLog = require("../models/CrmSalesRecordAuditLog");
const User = require("../models/User");
const SalesRep = require("../models/SalesRep");
const Bookshop = require("../models/Bookshop");
const Country = require("../models/Country");
const Individual = require("../models/Individual");
const School = require("../models/School");
const SurveyDispatch = require("../models/SurveyDispatch");
const { NIGERIAN_STATES, ORGANIZATION_TYPES, isFollowUpDirection } = require("../constants/crm");
const asyncHandler = require("../utils/asyncHandler");
const { sendSurveyEmail } = require("../mailtrap/email");
const { sendSurveyReminderSms, sendSurveySms } = require("../sms/xwireless");

const normalizePhoneNumber = (value = "") => value.replace(/\D/g, "");

const getStoredPhoneFields = (phoneNumber = "") => {
  const phone = (phoneNumber || "").trim();
  const normalizedPhoneNumber = normalizePhoneNumber(phone);

  return {
    phoneNumber: phone,
    normalizedPhoneNumber: normalizedPhoneNumber || null,
  };
};

const escapeRegex = (value = "") => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const capitalizeWords = (value = "") =>
  value
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  return { limit, page, skip };
};

const parseDateBoundary = (value, endOfDay = false) => {
  if (!value || typeof value !== "string") {
    return null;
  }

  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }

  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  if (endOfDay) {
    date.setHours(23, 59, 59, 999);
  } else {
    date.setHours(0, 0, 0, 0);
  }

  return date;
};

const formatDateOnly = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDashboardDateRange = (query) => {
  const period = query.period || "all";

  if (period === "all") {
    return null;
  }

  const now = new Date();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  if (period === "week") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const day = start.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diffToMonday);
    return { period, startDate: start, endDate: endOfToday };
  }

  if (period === "lastWeek") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const day = start.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diffToMonday - 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return { period, startDate: start, endDate: end };
  }

  if (period === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    start.setHours(0, 0, 0, 0);
    return { period, startDate: start, endDate: endOfToday };
  }

  if (period === "selectedMonth") {
    const match = String(query.month || "").match(/^(\d{4})-(\d{2})$/);

    if (!match) {
      const error = new Error("Choose a month in YYYY-MM format");
      error.statusCode = 400;
      throw error;
    }

    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;

    if (monthIndex < 0 || monthIndex > 11) {
      const error = new Error("Choose a valid month");
      error.statusCode = 400;
      throw error;
    }

    const start = new Date(year, monthIndex, 1);
    start.setHours(0, 0, 0, 0);
    const end = new Date(year, monthIndex + 1, 0);
    end.setHours(23, 59, 59, 999);
    return { period, startDate: start, endDate: end };
  }

  if (period === "year") {
    const start = new Date(now.getFullYear(), 0, 1);
    start.setHours(0, 0, 0, 0);
    return { period, startDate: start, endDate: endOfToday };
  }

  if (period === "custom") {
    const startDate = parseDateBoundary(query.startDate, false);
    const endDate = parseDateBoundary(query.endDate, true);

    if (!startDate || !endDate) {
      const error = new Error("Custom period requires valid startDate and endDate (YYYY-MM-DD)");
      error.statusCode = 400;
      throw error;
    }

    if (startDate > endDate) {
      const error = new Error("startDate must be before or equal to endDate");
      error.statusCode = 400;
      throw error;
    }

    return { period, startDate, endDate };
  }

  return null;
};

const applyDateRange = (filter, field, dateRange) => {
  if (!dateRange) {
    return filter;
  }

  return {
    ...filter,
    [field]: {
      $gte: dateRange.startDate,
      $lte: dateRange.endDate,
    },
  };
};

const canManageAllCrmRecords = (user) =>
  user?.role === "csrAdmin" || user?.role === "admin";

const buildInteractionAccessFilter = (user) =>
  canManageAllCrmRecords(user) ? {} : { owner: user._id };

const buildSalesRecordAccessFilter = (user) =>
  canManageAllCrmRecords(user) ? {} : { owner: user._id };

const buildInteractionFilter = (query, user) => {
  const filter = { ...buildInteractionAccessFilter(user) };

  if (query.direction) {
    filter.direction = query.direction;
  }

  if (query.category) {
    filter.category = query.category;
  }

  if (query.status) {
    filter.status = query.status;
  }

  if (query.state) {
    filter["customer.state"] = query.state;
  }

  if (query.country) {
    const country = String(query.country).trim();
    if (country) {
      filter["customer.country"] = new RegExp(`^${escapeRegex(country)}$`, "i");
    }
  }

  if (query.organizationType) {
    filter["customer.organizationType"] = query.organizationType;
  }

  if (query.owner && canManageAllCrmRecords(user)) {
    filter.owner = query.owner;
  }

  if (query.salesRep) {
    filter.salesRep = query.salesRep;
  }

  if (query.customerType) {
    filter.customerType = query.customerType;
  }

  if (query.search) {
    const search = query.search.trim();
    const phoneSearch = normalizePhoneNumber(search);
    filter.$or = [
      { "customer.schoolName": new RegExp(search, "i") },
      { "customer.address": new RegExp(search, "i") },
      { "customer.phoneNumber": new RegExp(search, "i") },
      ...(phoneSearch ? [{ "customer.normalizedPhoneNumber": phoneSearch }] : []),
    ];
  }

  const startDate = parseDateBoundary(query.startDate, false);
  const endDate = parseDateBoundary(query.endDate, true);

  if (startDate && endDate && startDate > endDate) {
    const error = new Error("startDate must be before or equal to endDate");
    error.statusCode = 400;
    throw error;
  }

  if (startDate || endDate) {
    filter.dateOfContact = {};
    if (startDate) {
      filter.dateOfContact.$gte = startDate;
    }
    if (endDate) {
      filter.dateOfContact.$lte = endDate;
    }
  }

  return filter;
};

const buildSalesRecordFilter = (query, user) => {
  const dateRange = parseDashboardDateRange(query);
  let filter = applyDateRange(
    { ...buildSalesRecordAccessFilter(user) },
    "saleDate",
    dateRange
  );

  if (!dateRange) {
    const startDate = parseDateBoundary(query.startDate, false);
    const endDate = parseDateBoundary(query.endDate, true);

    if (startDate && endDate && startDate > endDate) {
      const error = new Error("startDate must be before or equal to endDate");
      error.statusCode = 400;
      throw error;
    }

    if (startDate || endDate) {
      filter.saleDate = {};
      if (startDate) {
        filter.saleDate.$gte = startDate;
      }
      if (endDate) {
        filter.saleDate.$lte = endDate;
      }
    }
  }

  const conditions = [];

  if (query.bookClass) {
    conditions.push({
      $or: [{ bookClass: query.bookClass }, { "bookItems.bookClass": query.bookClass }],
    });
  }

  if (query.organizationType) {
    filter.organizationType = query.organizationType;
  }

  if (query.owner && canManageAllCrmRecords(user) && mongoose.Types.ObjectId.isValid(query.owner)) {
    filter.owner = query.owner;
  }

  if (query.search) {
    const search = query.search.trim();
    conditions.push({
      $or: [
        { schoolName: new RegExp(search, "i") },
        { location: new RegExp(search, "i") },
        { bookTitles: new RegExp(search, "i") },
        { "bookItems.title": new RegExp(search, "i") },
      ],
    });
  }

  if (conditions.length) {
    filter.$and = conditions;
  }

  return filter;
};

const ensureSalesRep = async (salesRepId) => {
  if (!salesRepId) {
    return null;
  }

  if (!mongoose.Types.ObjectId.isValid(salesRepId)) {
    const error = new Error("Invalid sales rep selected");
    error.statusCode = 400;
    throw error;
  }

  const salesRep = await SalesRep.findById(salesRepId);

  if (!salesRep) {
    const error = new Error("Sales rep not found");
    error.statusCode = 404;
    throw error;
  }

  return salesRep;
};

const resolveSalesRepId = (body, existingInteraction = null) => {
  if (body.salesRep === undefined) {
    return existingInteraction?.salesRep ?? null;
  }

  return body.salesRep || null;
};

const roundMoney = (value) => Number((Number(value) || 0).toFixed(2));

const clampPercent = (value) => Math.min(100, Math.max(0, roundMoney(value)));

const calcResolutionRate = (resolved = 0, unresolved = 0, pending = 0) => {
  const eligible = resolved + unresolved + pending;
  return eligible ? Math.round((resolved / eligible) * 100) : 0;
};

const buildDirectionCountFields = () => ({
  inbound: { $sum: { $cond: [{ $eq: ["$direction", "inbound"] }, 1, 0] } },
  outbound: { $sum: { $cond: [{ $eq: ["$direction", "outbound"] }, 1, 0] } },
  whatsapp: { $sum: { $cond: [{ $eq: ["$direction", "whatsapp"] }, 1, 0] } },
  sms: { $sum: { $cond: [{ $eq: ["$direction", "sms"] }, 1, 0] } },
  inboundFollowUp: { $sum: { $cond: [{ $eq: ["$direction", "inboundFollowUp"] }, 1, 0] } },
  outboundFollowUp: { $sum: { $cond: [{ $eq: ["$direction", "outboundFollowUp"] }, 1, 0] } },
  hoax: { $sum: { $cond: [{ $eq: ["$direction", "hoax"] }, 1, 0] } },
});

const mapDirectionCounts = (rows = []) =>
  rows.reduce((counts, row) => {
    if (row._id) {
      counts[row._id] = row.count;
    }
    return counts;
  }, {});

const CSR_USER_FIELDS = "name csrDisplayName staffId role";

const getCsrDisplayName = (user) => user?.csrDisplayName || user?.name || "";

const buildSalesRecordBookPayload = (body) => {
  const submittedItems = Array.isArray(body.bookItems) ? body.bookItems : [];
  const bookItems = submittedItems
    .map((item) => {
      const quantity = Math.max(1, Number(item.quantity) || 1);
      const price = roundMoney(item.price);
      const discountPercent = clampPercent(
        item.discountPercent === undefined ? body.discountPercent : item.discountPercent
      );
      const subtotalPrice = roundMoney(price * quantity);
      const discountAmount = roundMoney((subtotalPrice * discountPercent) / 100);
      const totalPrice = roundMoney(Math.max(0, subtotalPrice - discountAmount));

      const bookClass = (item.bookClass || body.bookClass || "").trim();

      return {
        title: capitalizeWords(item.title || ""),
        ...(bookClass ? { bookClass } : {}),
        price,
        quantity,
        discountPercent,
        discountAmount,
        subtotalPrice,
        totalPrice,
      };
    })
    .filter((item) => item.title);

  const fallbackTitles = capitalizeWords(body.bookTitles || "");
  const bookTitles = bookItems.length
    ? bookItems.map((item) => item.title).join(", ")
    : fallbackTitles;
  const subtotalPrice = roundMoney(
    bookItems.reduce((total, item) => total + item.subtotalPrice, 0)
  );
  const discountAmount = roundMoney(
    bookItems.reduce((total, item) => total + item.discountAmount, 0)
  );
  const totalPrice = roundMoney(bookItems.reduce((total, item) => total + item.totalPrice, 0));
  const quantitySold = bookItems.length
    ? bookItems.reduce((total, item) => total + item.quantity, 0)
    : Number(body.quantitySold);

  return {
    bookTitles,
    bookItems,
    quantitySold,
    subtotalPrice,
    discountPercent: body.discountPercent ? clampPercent(body.discountPercent) : 0,
    discountAmount,
    totalPrice,
  };
};

const buildInteractionPayload = async (body, user, existingInteraction = null) => {
  const phoneNumber = body.phoneNumber || existingInteraction?.customer?.phoneNumber || "";
  const normalizedPhoneNumber = normalizePhoneNumber(phoneNumber);

  await ensureSalesRep(resolveSalesRepId(body, existingInteraction));

  const owner =
    canManageAllCrmRecords(user) && body.owner && mongoose.Types.ObjectId.isValid(body.owner)
      ? body.owner
      : existingInteraction?.owner || user._id;

  const existingCustomer = existingInteraction?.customer || {};
  const existingRequestQty = existingInteraction?.requestQuantity;

  const direction = body.direction ?? existingInteraction?.direction;
  const isFollowUp = isFollowUpDirection(direction);

  return {
    direction,
    category: body.category ?? existingInteraction?.category,
    customer: {
      organizationType:
        body.organizationType ?? existingCustomer.organizationType ?? "school",
      schoolName: capitalizeWords(body.schoolName || existingCustomer.schoolName || ""),
      address: capitalizeWords(body.address || existingCustomer.address || ""),
      country: capitalizeWords(body.country || existingCustomer.country || ""),
      state: body.state || existingCustomer.state || undefined,
      phoneNumber: phoneNumber.trim(),
      normalizedPhoneNumber,
    },
    dateOfContact: body.dateOfContact || existingInteraction?.dateOfContact || new Date(),
    medium: body.medium ?? existingInteraction?.medium,
    customerType: body.customerType ?? existingInteraction?.customerType,
    callerStatus: body.callerStatus ?? existingInteraction?.callerStatus,
    complaintNature: capitalizeWords(body.complaintNature || existingInteraction?.complaintNature || ""),
    bookTitles: capitalizeWords(body.bookTitles || existingInteraction?.bookTitles || ""),
    requestQuantity:
      body.requestQuantity === null || body.requestQuantity === undefined || body.requestQuantity === ""
        ? (existingRequestQty ?? null)
        : Number(body.requestQuantity),
    status: isFollowUp
      ? null
      : body.status ?? existingInteraction?.status ?? "resolved",
    remark: (body.remark || existingInteraction?.remark || "").trim(),
    salesRep: resolveSalesRepId(body, existingInteraction),
    owner,
    createdBy: existingInteraction?.createdBy || user._id,
    updatedBy: user._id,
    phoneLineLabel: body.phoneLineLabel ?? existingInteraction?.phoneLineLabel ?? "",
    csrPhoneNumber: (body.csrPhoneNumber || existingInteraction?.csrPhoneNumber || "").trim(),
    callReference: (body.callReference || existingInteraction?.callReference || "").trim(),
  };
};

const buildSalesRecordPayload = (body, user) => ({
  organizationType: body.organizationType || "school",
  schoolName: capitalizeWords(body.schoolName || ""),
  location: capitalizeWords(body.location || ""),
  ...buildSalesRecordBookPayload(body),
  ...((body.bookClass || body.bookItems?.[0]?.bookClass || "").trim()
    ? { bookClass: (body.bookClass || body.bookItems?.[0]?.bookClass || "").trim() }
    : {}),
  saleDate: body.saleDate || new Date(),
  owner: user._id,
  createdBy: user._id,
  updatedBy: user._id,
});

const findScopedInteraction = async (interactionId, user) => {
  if (!mongoose.Types.ObjectId.isValid(interactionId)) {
    return null;
  }

  return CrmInteraction.findOne({
    _id: interactionId,
    ...buildInteractionAccessFilter(user),
  }).populate("owner", CSR_USER_FIELDS).populate("salesRep", "name state location");
};

const listInteractions = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const filter = buildInteractionFilter(req.query, req.user);

  const [interactions, total] = await Promise.all([
    CrmInteraction.find(filter)
      .populate("owner", CSR_USER_FIELDS)
      .populate("salesRep", "name state location")
      .sort({ dateOfContact: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    CrmInteraction.countDocuments(filter),
  ]);

  const interactionIds = interactions.map((interaction) => interaction._id);
  const surveySummary =
    interactionIds.length > 0
      ? await SurveyDispatch.aggregate([
          { $match: { interaction: { $in: interactionIds } } },
          { $sort: { createdAt: -1 } },
          {
            $group: {
              _id: "$interaction",
              count: { $sum: 1 },
              lastSentAt: { $max: "$sentAt" },
              latestSurveyDispatchId: { $first: "$_id" },
              latestSurveyDispatchStatus: { $first: "$status" },
              latestSurveyDispatchPhone: { $first: "$customerPhoneNumber" },
              latestSurveyDispatchReminderSentAt: { $first: "$reminderSentAt" },
            },
          },
        ])
      : [];
  const surveyByInteraction = new Map(
    surveySummary.map((row) => [row._id.toString(), row])
  );

  const enrichedInteractions = interactions.map((interaction) => {
    const surveyInfo = surveyByInteraction.get(interaction._id.toString());

    return {
      ...interaction.toObject(),
      surveyTriggered: Boolean(surveyInfo),
      surveyDispatchCount: surveyInfo?.count ?? 0,
      lastSurveySentAt: surveyInfo?.lastSentAt ?? null,
      latestSurveyDispatchId: surveyInfo?.latestSurveyDispatchId ?? null,
      latestSurveyDispatchStatus: surveyInfo?.latestSurveyDispatchStatus ?? null,
      latestSurveyDispatchPhone: surveyInfo?.latestSurveyDispatchPhone ?? null,
      latestSurveyDispatchReminderSentAt: surveyInfo?.latestSurveyDispatchReminderSentAt ?? null,
    };
  });

  res.json({
    interactions: enrichedInteractions,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const getInteraction = asyncHandler(async (req, res) => {
  const interaction = await findScopedInteraction(req.params.id, req.user);

  if (!interaction) {
    res.status(404);
    throw new Error("CRM interaction not found");
  }

  res.json({ interaction });
});

const createInteraction = asyncHandler(async (req, res) => {
  const payload = await buildInteractionPayload(req.body, req.user);
  const interaction = await CrmInteraction.create(payload);
  const populated = await CrmInteraction.findById(interaction._id)
    .populate("owner", CSR_USER_FIELDS)
    .populate("salesRep", "name state location");

  res.status(201).json({ interaction: populated });
});

const updateInteraction = asyncHandler(async (req, res) => {
  if (req.user?.role === "csrAdmin") {
    res.status(403);
    throw new Error("CSR admins have read-only access to tickets.");
  }

  const interaction = await CrmInteraction.findOne({
    _id: req.params.id,
    ...buildInteractionAccessFilter(req.user),
  });

  if (!interaction) {
    res.status(404);
    throw new Error("CRM interaction not found");
  }

  const payload = await buildInteractionPayload(req.body, req.user, interaction);
  Object.assign(interaction, payload);
  await interaction.save();

  const populated = await CrmInteraction.findById(interaction._id)
    .populate("owner", CSR_USER_FIELDS)
    .populate("salesRep", "name state location");

  res.json({ interaction: populated });
});

const deleteInteraction = asyncHandler(async (req, res) => {
  if (!canManageAllCrmRecords(req.user)) {
    res.status(403);
    throw new Error("Only CSR admins can delete tickets.");
  }

  const interaction = await CrmInteraction.findById(req.params.id);

  if (!interaction) {
    res.status(404);
    throw new Error("CRM interaction not found");
  }

  await Promise.all([
    SurveyDispatch.deleteMany({ interaction: interaction._id }),
    interaction.deleteOne(),
  ]);

  res.json({ message: "CRM ticket deleted successfully" });
});

const listCustomers = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const match = buildInteractionFilter(req.query, req.user);
  delete match.direction;
  delete match.category;
  delete match.status;

  const [summary] = await CrmInteraction.aggregate([
    { $match: match },
    { $sort: { dateOfContact: -1, createdAt: -1 } },
    {
      $group: {
        _id: "$customer.normalizedPhoneNumber",
        schoolName: { $first: "$customer.schoolName" },
        organizationType: { $first: "$customer.organizationType" },
        address: { $first: "$customer.address" },
        country: { $first: "$customer.country" },
        state: { $first: "$customer.state" },
        phoneNumber: { $first: "$customer.phoneNumber" },
        customerType: { $first: "$customerType" },
        callerStatus: { $first: "$callerStatus" },
        lastContactDate: { $first: "$dateOfContact" },
        lastDirection: { $first: "$direction" },
        lastCategory: { $first: "$category" },
        totalInteractions: { $sum: 1 },
        unresolvedCount: {
          $sum: {
            $cond: [{ $eq: ["$status", "unresolved"] }, 1, 0],
          },
        },
      },
    },
    { $sort: { lastContactDate: -1 } },
    {
      $facet: {
        data: [{ $skip: skip }, { $limit: limit }],
        totalCount: [{ $count: "count" }],
      },
    },
  ]);

  const customers = summary?.data || [];
  const total = summary?.totalCount?.[0]?.count || 0;

  res.json({
    customers,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const getCustomerLookup = asyncHandler(async (req, res) => {
  const normalizedPhoneNumber = normalizePhoneNumber(req.query.phoneNumber || "");

  if (!normalizedPhoneNumber) {
    res.status(400);
    throw new Error("phoneNumber query parameter is required");
  }

  const filter = {
    "customer.normalizedPhoneNumber": normalizedPhoneNumber,
    ...buildInteractionAccessFilter(req.user),
  };

  const [latestInteraction, interactionCount] = await Promise.all([
    CrmInteraction.findOne(filter)
      .populate("owner", CSR_USER_FIELDS)
      .populate("salesRep", "name state location")
      .sort({ dateOfContact: -1, createdAt: -1 }),
    CrmInteraction.countDocuments(filter),
  ]);

  if (!latestInteraction) {
    return res.json({
      customer: null,
      interactionCount: 0,
    });
  }

  res.json({
    customer: {
      organizationType: latestInteraction.customer.organizationType || "school",
      schoolName: latestInteraction.customer.schoolName,
      address: latestInteraction.customer.address,
      country: latestInteraction.customer.country,
      state: latestInteraction.customer.state,
      phoneNumber: latestInteraction.customer.phoneNumber,
      customerType: latestInteraction.customerType,
      callerStatus: interactionCount > 1 ? "repeatCaller" : "firstCaller",
      latestInteraction,
    },
    interactionCount,
  });
});

const getCustomerHistory = asyncHandler(async (req, res) => {
  const normalizedPhoneNumber = normalizePhoneNumber(req.query.phoneNumber || "");

  if (!normalizedPhoneNumber) {
    res.status(400);
    throw new Error("phoneNumber query parameter is required");
  }

  const interactions = await CrmInteraction.find({
    "customer.normalizedPhoneNumber": normalizedPhoneNumber,
  })
    .populate("owner", CSR_USER_FIELDS)
    .populate("salesRep", "name state location")
    .sort({ dateOfContact: -1, createdAt: -1 });

  res.json({ interactions });
});

const buildSalesRepFilter = (query) => {
  const filter = {};

  if (query.state) {
    filter.state = query.state;
  }

  if (query.isActive !== undefined && query.isActive !== "") {
    filter.isActive = query.isActive === "true";
  }

  if (query.search) {
    const search = query.search.trim();
    filter.$or = [
      { name: new RegExp(search, "i") },
      { state: new RegExp(search, "i") },
      { location: new RegExp(search, "i") },
      { phoneNumber: new RegExp(search, "i") },
      { email: new RegExp(search, "i") },
    ];
  }

  return filter;
};

const listSalesReps = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const filter = buildSalesRepFilter(req.query);

  const [salesReps, total] = await Promise.all([
    SalesRep.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
    SalesRep.countDocuments(filter),
  ]);

  res.json({
    salesReps,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const createSalesRep = asyncHandler(async (req, res) => {
  const salesRep = await SalesRep.create({
    name: capitalizeWords(req.body.name || ""),
    state: req.body.state,
    location: (req.body.location || "").trim(),
    phoneNumber: (req.body.phoneNumber || "").trim(),
    email: (req.body.email || "").trim().toLowerCase(),
    isActive: req.body.isActive !== false,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });

  res.status(201).json({ salesRep });
});

const importSalesReps = asyncHandler(async (req, res) => {
  const salesReps = Array.isArray(req.body.salesReps) ? req.body.salesReps : [];

  if (!salesReps.length) {
    res.status(400);
    throw new Error("Provide at least one sales rep to import");
  }

  const operations = salesReps.map((entry) => ({
    updateOne: {
      filter: {
        name: capitalizeWords(entry.name || ""),
        state: entry.state,
        location: (entry.location || "").trim(),
      },
      update: {
        $set: {
          phoneNumber: (entry.phoneNumber || "").trim(),
          email: (entry.email || "").trim().toLowerCase(),
          isActive: entry.isActive !== false,
          updatedBy: req.user._id,
        },
        $setOnInsert: {
          createdBy: req.user._id,
        },
      },
      upsert: true,
    },
  }));

  await SalesRep.bulkWrite(operations);

  res.status(201).json({ message: "Sales reps imported successfully" });
});

const resolveNigerianState = (value = "") => {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const match = NIGERIAN_STATES.find(
    (state) => state.toLowerCase() === trimmed.toLowerCase()
  );

  return match || null;
};

const buildSchoolLookupFilter = (entry) => {
  const phoneFields = getStoredPhoneFields(entry.phoneNumber);
  const conditions = [
    {
      schoolName: new RegExp(`^${escapeRegex(entry.schoolName)}$`, "i"),
      state: entry.state,
      address: new RegExp(`^${escapeRegex(entry.address || "")}$`, "i"),
    },
  ];

  if (phoneFields.normalizedPhoneNumber) {
    conditions.unshift({ normalizedPhoneNumber: phoneFields.normalizedPhoneNumber });
  }

  return { $or: conditions };
};

const normalizeStoredSchoolPhones = async () => {
  await School.updateMany(
    { normalizedPhoneNumber: { $in: ["", null] } },
    { $unset: { normalizedPhoneNumber: "" } }
  );
};

const dedupeSchoolEntries = (entries) => {
  const seen = new Map();

  entries.forEach((entry, index) => {
    const normalizedPhoneNumber = normalizePhoneNumber(entry.phoneNumber || "");
    const key = normalizedPhoneNumber
      ? `phone:${normalizedPhoneNumber}`
      : `school:${entry.schoolName}|${entry.state}|${entry.address}`.toLowerCase();

    seen.set(key, { entry, index });
  });

  return Array.from(seen.values());
};

const upsertSchoolEntry = async (entry, userId) => {
  const phoneFields = getStoredPhoneFields(entry.phoneNumber);
  const payload = {
    schoolName: entry.schoolName,
    address: entry.address,
    state: entry.state,
    phoneNumber: phoneFields.phoneNumber,
    updatedBy: userId,
  };

  if (phoneFields.normalizedPhoneNumber) {
    payload.normalizedPhoneNumber = phoneFields.normalizedPhoneNumber;
  }

  const applyPhoneFields = (document) => {
    Object.assign(document, payload);

    if (!phoneFields.normalizedPhoneNumber) {
      document.normalizedPhoneNumber = undefined;
    }
  };

  let existing = await School.findOne(buildSchoolLookupFilter(entry));

  if (existing) {
    if (
      phoneFields.normalizedPhoneNumber &&
      existing.normalizedPhoneNumber &&
      existing.normalizedPhoneNumber !== phoneFields.normalizedPhoneNumber
    ) {
      const phoneOwner = await School.findOne({
        normalizedPhoneNumber: phoneFields.normalizedPhoneNumber,
        _id: { $ne: existing._id },
      });

      if (phoneOwner) {
        return { action: "skipped", reason: "Duplicate record skipped (phone already exists)" };
      }
    }

    applyPhoneFields(existing);
    await existing.save();
    return { action: "updated", school: existing };
  }

  if (phoneFields.normalizedPhoneNumber) {
    existing = await School.findOne({
      normalizedPhoneNumber: phoneFields.normalizedPhoneNumber,
    });

    if (existing) {
      applyPhoneFields(existing);
      await existing.save();
      return { action: "updated", school: existing };
    }
  }

  try {
    const school = await School.create({
      ...payload,
      createdBy: userId,
    });
    return { action: "inserted", school };
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    existing =
      (await School.findOne(buildSchoolLookupFilter(entry))) ||
      (phoneFields.normalizedPhoneNumber
        ? await School.findOne({ normalizedPhoneNumber: phoneFields.normalizedPhoneNumber })
        : null);

    if (!existing) {
      return { action: "skipped", reason: "Duplicate record skipped" };
    }

    applyPhoneFields(existing);
    await existing.save();
    return { action: "updated", school: existing };
  }
};

const listSchools = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const filter = {};

  if (req.query.state) {
    filter.state = req.query.state;
  }

  if (req.query.search) {
    const search = req.query.search.trim();
    const phoneSearch = normalizePhoneNumber(search);
    const searchPattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { schoolName: searchPattern },
      { address: searchPattern },
      { phoneNumber: searchPattern },
      ...(phoneSearch ? [{ normalizedPhoneNumber: phoneSearch }] : []),
    ];
  }

  const [schools, total] = await Promise.all([
    School.find(filter).sort({ schoolName: 1, createdAt: -1 }).skip(skip).limit(limit),
    School.countDocuments(filter),
  ]);

  console.log("[listSchools]", {
    search: req.query.search || null,
    state: req.query.state || null,
    limit,
    page,
    total,
    returned: schools.length,
    sample: schools.slice(0, 3).map((school) => ({
      id: school._id,
      schoolName: school.schoolName,
      state: school.state,
    })),
  });

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(200).json({
    schools,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const createSchool = asyncHandler(async (req, res) => {
  await normalizeStoredSchoolPhones();

  const schoolName = (req.body.schoolName || "").trim();
  const state = resolveNigerianState(req.body.state || "");

  if (!schoolName) {
    res.status(400);
    throw new Error("School name is required");
  }

  if (!state) {
    res.status(400);
    throw new Error("A valid Nigerian state is required");
  }

  const entry = {
    schoolName: capitalizeWords(schoolName),
    address: capitalizeWords(req.body.address || ""),
    state,
    phoneNumber: (req.body.phoneNumber || "").trim(),
  };

  const result = await upsertSchoolEntry(entry, req.user._id);

  console.log("[createSchool]", {
    requested: entry,
    action: result.action,
    schoolId: result.school?._id,
    schoolName: result.school?.schoolName,
    state: result.school?.state,
    skippedReason: result.reason || null,
  });

  if (result.action === "skipped") {
    res.status(409);
    throw new Error(result.reason || "Could not add school");
  }

  const school = result.school || (await School.findOne(buildSchoolLookupFilter(entry)));

  if (!school) {
    res.status(500);
    throw new Error("School was saved but could not be loaded");
  }

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(result.action === "inserted" ? 201 : 200).json({
    school,
    action: result.action,
    message:
      result.action === "inserted"
        ? "School added to the directory"
        : "Existing school record updated",
  });
});

const DEFAULT_COUNTRY_NAME = "Nigeria";

const ensureDefaultCountry = async (userId) => {
  const existing = await Country.findOne({
    name: new RegExp(`^${escapeRegex(DEFAULT_COUNTRY_NAME)}$`, "i"),
  });

  if (existing) {
    return existing;
  }

  try {
    return await Country.create({
      name: DEFAULT_COUNTRY_NAME,
      createdBy: userId,
      updatedBy: userId,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return Country.findOne({
        name: new RegExp(`^${escapeRegex(DEFAULT_COUNTRY_NAME)}$`, "i"),
      });
    }

    throw error;
  }
};

const listCountries = asyncHandler(async (req, res) => {
  await ensureDefaultCountry(req.user._id);

  const { limit, page, skip } = parsePagination(req.query);
  const filter = {};

  if (req.query.search) {
    const search = req.query.search.trim();
    filter.name = new RegExp(escapeRegex(search), "i");
  }

  const [countries, total] = await Promise.all([
    Country.find(filter).sort({ name: 1, createdAt: -1 }).skip(skip).limit(limit),
    Country.countDocuments(filter),
  ]);

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(200).json({
    countries,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const createCountry = asyncHandler(async (req, res) => {
  await ensureDefaultCountry(req.user._id);

  const name = capitalizeWords((req.body.name || "").trim());

  if (!name) {
    res.status(400);
    throw new Error("Country name is required");
  }

  const existing = await Country.findOne({
    name: new RegExp(`^${escapeRegex(name)}$`, "i"),
  });

  if (existing) {
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    });

    return res.status(200).json({
      country: existing,
      action: "existing",
      message: "Country already exists in the directory",
    });
  }

  let country;

  try {
    country = await Country.create({
      name,
      createdBy: req.user._id,
      updatedBy: req.user._id,
    });
  } catch (error) {
    if (error?.code === 11000) {
      country = await Country.findOne({
        name: new RegExp(`^${escapeRegex(name)}$`, "i"),
      });

      if (country) {
        res.set({
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        });

        return res.status(200).json({
          country,
          action: "existing",
          message: "Country already exists in the directory",
        });
      }
    }

    throw error;
  }

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(201).json({
    country,
    action: "inserted",
    message: "Country added to the directory",
  });
});

const buildBookshopLookupFilter = (entry) => {
  const phoneFields = getStoredPhoneFields(entry.phoneNumber);
  const conditions = [
    {
      bookshopName: new RegExp(`^${escapeRegex(entry.bookshopName)}$`, "i"),
      state: entry.state,
      address: new RegExp(`^${escapeRegex(entry.address || "")}$`, "i"),
    },
  ];

  if (phoneFields.normalizedPhoneNumber) {
    conditions.unshift({ normalizedPhoneNumber: phoneFields.normalizedPhoneNumber });
  }

  return { $or: conditions };
};

const normalizeStoredBookshopPhones = async () => {
  await Bookshop.updateMany(
    { normalizedPhoneNumber: { $in: ["", null] } },
    { $unset: { normalizedPhoneNumber: "" } }
  );
};

const upsertBookshopEntry = async (entry, userId) => {
  const phoneFields = getStoredPhoneFields(entry.phoneNumber);
  const payload = {
    bookshopName: entry.bookshopName,
    address: entry.address,
    state: entry.state,
    phoneNumber: phoneFields.phoneNumber,
    updatedBy: userId,
  };

  if (phoneFields.normalizedPhoneNumber) {
    payload.normalizedPhoneNumber = phoneFields.normalizedPhoneNumber;
  }

  const applyPhoneFields = (document) => {
    Object.assign(document, payload);

    if (!phoneFields.normalizedPhoneNumber) {
      document.normalizedPhoneNumber = undefined;
    }
  };

  let existing = await Bookshop.findOne(buildBookshopLookupFilter(entry));

  if (existing) {
    if (
      phoneFields.normalizedPhoneNumber &&
      existing.normalizedPhoneNumber &&
      existing.normalizedPhoneNumber !== phoneFields.normalizedPhoneNumber
    ) {
      const phoneOwner = await Bookshop.findOne({
        normalizedPhoneNumber: phoneFields.normalizedPhoneNumber,
        _id: { $ne: existing._id },
      });

      if (phoneOwner) {
        return { action: "skipped", reason: "Duplicate record skipped (phone already exists)" };
      }
    }

    applyPhoneFields(existing);
    await existing.save();
    return { action: "updated", bookshop: existing };
  }

  if (phoneFields.normalizedPhoneNumber) {
    existing = await Bookshop.findOne({
      normalizedPhoneNumber: phoneFields.normalizedPhoneNumber,
    });

    if (existing) {
      applyPhoneFields(existing);
      await existing.save();
      return { action: "updated", bookshop: existing };
    }
  }

  try {
    const bookshop = await Bookshop.create({
      ...payload,
      createdBy: userId,
    });
    return { action: "inserted", bookshop };
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    existing =
      (await Bookshop.findOne(buildBookshopLookupFilter(entry))) ||
      (phoneFields.normalizedPhoneNumber
        ? await Bookshop.findOne({ normalizedPhoneNumber: phoneFields.normalizedPhoneNumber })
        : null);

    if (!existing) {
      return { action: "skipped", reason: "Duplicate record skipped" };
    }

    applyPhoneFields(existing);
    await existing.save();
    return { action: "updated", bookshop: existing };
  }
};

const listBookshops = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const filter = {};

  if (req.query.state) {
    filter.state = req.query.state;
  }

  if (req.query.search) {
    const search = req.query.search.trim();
    const phoneSearch = normalizePhoneNumber(search);
    const searchPattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { bookshopName: searchPattern },
      { address: searchPattern },
      { phoneNumber: searchPattern },
      ...(phoneSearch ? [{ normalizedPhoneNumber: phoneSearch }] : []),
    ];
  }

  const [bookshops, total] = await Promise.all([
    Bookshop.find(filter).sort({ bookshopName: 1, createdAt: -1 }).skip(skip).limit(limit),
    Bookshop.countDocuments(filter),
  ]);

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(200).json({
    bookshops,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const createBookshop = asyncHandler(async (req, res) => {
  await normalizeStoredBookshopPhones();

  const bookshopName = (req.body.bookshopName || "").trim();
  const state = resolveNigerianState(req.body.state || "");

  if (!bookshopName) {
    res.status(400);
    throw new Error("Bookshop name is required");
  }

  if (!state) {
    res.status(400);
    throw new Error("A valid Nigerian state is required");
  }

  const entry = {
    bookshopName: capitalizeWords(bookshopName),
    address: capitalizeWords(req.body.address || ""),
    state,
    phoneNumber: (req.body.phoneNumber || "").trim(),
  };

  const result = await upsertBookshopEntry(entry, req.user._id);

  if (result.action === "skipped") {
    res.status(409);
    throw new Error(result.reason || "Could not add bookshop");
  }

  const bookshop =
    result.bookshop || (await Bookshop.findOne(buildBookshopLookupFilter(entry)));

  if (!bookshop) {
    res.status(500);
    throw new Error("Bookshop was saved but could not be loaded");
  }

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(result.action === "inserted" ? 201 : 200).json({
    bookshop,
    action: result.action,
    message:
      result.action === "inserted"
        ? "Bookshop added to the directory"
        : "Existing bookshop record updated",
  });
});

const buildIndividualLookupFilter = (entry) => {
  const phoneFields = getStoredPhoneFields(entry.phoneNumber);
  const nameAddressFilter = {
    individualName: new RegExp(`^${escapeRegex(entry.individualName)}$`, "i"),
    address: new RegExp(`^${escapeRegex(entry.address || "")}$`, "i"),
  };

  if (entry.state) {
    nameAddressFilter.state = entry.state;
  }

  const conditions = [nameAddressFilter];

  if (phoneFields.normalizedPhoneNumber) {
    conditions.unshift({ normalizedPhoneNumber: phoneFields.normalizedPhoneNumber });
  }

  return { $or: conditions };
};

const normalizeStoredIndividualPhones = async () => {
  await Individual.updateMany(
    { normalizedPhoneNumber: { $in: ["", null] } },
    { $unset: { normalizedPhoneNumber: "" } }
  );
};

const upsertIndividualEntry = async (entry, userId) => {
  const phoneFields = getStoredPhoneFields(entry.phoneNumber);
  const payload = {
    individualName: entry.individualName,
    address: entry.address,
    phoneNumber: phoneFields.phoneNumber,
    updatedBy: userId,
  };

  if (entry.state) {
    payload.state = entry.state;
  }

  if (phoneFields.normalizedPhoneNumber) {
    payload.normalizedPhoneNumber = phoneFields.normalizedPhoneNumber;
  }

  const applyPhoneFields = (document) => {
    Object.assign(document, payload);

    if (!entry.state) {
      document.state = undefined;
    }

    if (!phoneFields.normalizedPhoneNumber) {
      document.normalizedPhoneNumber = undefined;
    }
  };

  let existing = await Individual.findOne(buildIndividualLookupFilter(entry));

  if (existing) {
    if (
      phoneFields.normalizedPhoneNumber &&
      existing.normalizedPhoneNumber &&
      existing.normalizedPhoneNumber !== phoneFields.normalizedPhoneNumber
    ) {
      const phoneOwner = await Individual.findOne({
        normalizedPhoneNumber: phoneFields.normalizedPhoneNumber,
        _id: { $ne: existing._id },
      });

      if (phoneOwner) {
        return { action: "skipped", reason: "Duplicate record skipped (phone already exists)" };
      }
    }

    applyPhoneFields(existing);
    await existing.save();
    return { action: "updated", individual: existing };
  }

  if (phoneFields.normalizedPhoneNumber) {
    existing = await Individual.findOne({
      normalizedPhoneNumber: phoneFields.normalizedPhoneNumber,
    });

    if (existing) {
      applyPhoneFields(existing);
      await existing.save();
      return { action: "updated", individual: existing };
    }
  }

  try {
    const individual = await Individual.create({
      ...payload,
      createdBy: userId,
    });
    return { action: "inserted", individual };
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    existing =
      (await Individual.findOne(buildIndividualLookupFilter(entry))) ||
      (phoneFields.normalizedPhoneNumber
        ? await Individual.findOne({ normalizedPhoneNumber: phoneFields.normalizedPhoneNumber })
        : null);

    if (!existing) {
      return { action: "skipped", reason: "Duplicate record skipped" };
    }

    applyPhoneFields(existing);
    await existing.save();
    return { action: "updated", individual: existing };
  }
};

const listIndividuals = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const filter = {};

  if (req.query.state) {
    filter.state = req.query.state;
  }

  if (req.query.search) {
    const search = req.query.search.trim();
    const phoneSearch = normalizePhoneNumber(search);
    const searchPattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { individualName: searchPattern },
      { address: searchPattern },
      { phoneNumber: searchPattern },
      ...(phoneSearch ? [{ normalizedPhoneNumber: phoneSearch }] : []),
    ];
  }

  const [individuals, total] = await Promise.all([
    Individual.find(filter).sort({ individualName: 1, createdAt: -1 }).skip(skip).limit(limit),
    Individual.countDocuments(filter),
  ]);

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(200).json({
    individuals,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const createIndividual = asyncHandler(async (req, res) => {
  await normalizeStoredIndividualPhones();

  const individualName = (req.body.individualName || "").trim();
  const state = resolveNigerianState(req.body.state || "");

  if (!individualName) {
    res.status(400);
    throw new Error("Individual name is required");
  }

  if (req.body.state && !state) {
    res.status(400);
    throw new Error("Provide a valid Nigerian state or leave state blank");
  }

  const entry = {
    individualName: capitalizeWords(individualName),
    address: capitalizeWords(req.body.address || ""),
    phoneNumber: (req.body.phoneNumber || "").trim(),
  };

  if (state) {
    entry.state = state;
  }

  const result = await upsertIndividualEntry(entry, req.user._id);

  if (result.action === "skipped") {
    res.status(409);
    throw new Error(result.reason || "Could not add individual");
  }

  const individual =
    result.individual || (await Individual.findOne(buildIndividualLookupFilter(entry)));

  if (!individual) {
    res.status(500);
    throw new Error("Individual was saved but could not be loaded");
  }

  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });

  res.status(result.action === "inserted" ? 201 : 200).json({
    individual,
    action: result.action,
    message:
      result.action === "inserted"
        ? "Individual added to the directory"
        : "Existing individual record updated",
  });
});

const importSchools = asyncHandler(async (req, res) => {
  await normalizeStoredSchoolPhones();

  const schools = Array.isArray(req.body.schools) ? req.body.schools : [];

  if (!schools.length) {
    res.status(400);
    throw new Error("Provide at least one school to import");
  }

  const validEntries = [];
  const skipped = [];

  schools.forEach((entry, index) => {
    const schoolName = (entry.schoolName || "").trim();
    const state = resolveNigerianState(entry.state || "");

    if (!schoolName || !state) {
      skipped.push({
        row: index + 1,
        reason: !schoolName ? "Missing school name" : "Invalid or missing state",
      });
      return;
    }

    const phoneNumber = (entry.phoneNumber || "").trim();
    const phoneFields = getStoredPhoneFields(phoneNumber);

    validEntries.push({
      schoolName: capitalizeWords(schoolName),
      address: capitalizeWords(entry.address || ""),
      state,
      phoneNumber: phoneFields.phoneNumber,
      normalizedPhoneNumber: phoneFields.normalizedPhoneNumber,
      sourceRow: index + 1,
    });
  });

  if (!validEntries.length) {
    res.status(400);
    throw new Error("No valid school records were found to import");
  }

  const dedupedEntries = dedupeSchoolEntries(validEntries);
  const duplicateRowsSkipped = validEntries.length - dedupedEntries.length;

  let inserted = 0;
  let updated = 0;

  for (const { entry, index } of dedupedEntries) {
    try {
      const result = await upsertSchoolEntry(entry, req.user._id);

      if (result.action === "inserted") {
        inserted += 1;
      } else if (result.action === "updated") {
        updated += 1;
      } else {
        skipped.push({
          row: entry.sourceRow || index + 1,
          reason: result.reason || "Duplicate record skipped",
        });
      }
    } catch (error) {
      skipped.push({
        row: entry.sourceRow || index + 1,
        reason: error.message || "Failed to import row",
      });
    }
  }

  if (duplicateRowsSkipped > 0) {
    skipped.push({
      row: null,
      reason: `${duplicateRowsSkipped} duplicate row(s) in this batch were skipped`,
    });
  }

  res.status(201).json({
    message: "School import batch completed",
    imported: inserted + updated,
    inserted,
    updated,
    skipped,
  });
});

const updateSalesRep = asyncHandler(async (req, res) => {
  const salesRep = await SalesRep.findById(req.params.id);

  if (!salesRep) {
    res.status(404);
    throw new Error("Sales rep not found");
  }

  if (req.body.name !== undefined) {
    salesRep.name = capitalizeWords(req.body.name);
  }
  if (req.body.state !== undefined) {
    salesRep.state = req.body.state;
  }
  if (req.body.location !== undefined) {
    salesRep.location = req.body.location.trim();
  }
  if (req.body.phoneNumber !== undefined) {
    salesRep.phoneNumber = req.body.phoneNumber.trim();
  }
  if (req.body.email !== undefined) {
    salesRep.email = req.body.email.trim().toLowerCase();
  }
  if (req.body.isActive !== undefined) {
    salesRep.isActive = Boolean(req.body.isActive);
  }

  salesRep.updatedBy = req.user._id;
  await salesRep.save();

  res.json({ salesRep });
});

const deleteSalesRep = asyncHandler(async (req, res) => {
  const salesRep = await SalesRep.findById(req.params.id);

  if (!salesRep) {
    res.status(404);
    throw new Error("Sales rep not found");
  }

  await salesRep.deleteOne();
  res.json({ message: "Sales rep deleted successfully" });
});

const listSalesRecords = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const dateRange = parseDashboardDateRange(req.query);
  const filter = buildSalesRecordFilter(req.query, req.user);

  const [records, total, totals] = await Promise.all([
    CrmSalesRecord.find(filter)
      .populate("owner", CSR_USER_FIELDS)
      .sort({ saleDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    CrmSalesRecord.countDocuments(filter),
    CrmSalesRecord.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalQuantitySold: { $sum: "$quantitySold" },
          totalSalesValue: { $sum: "$totalPrice" },
        },
      },
    ]),
  ]);

  res.json({
    records,
    summary: {
      totalRecords: total,
      totalQuantitySold: totals[0]?.totalQuantitySold || 0,
      totalSalesValue: totals[0]?.totalSalesValue || 0,
    },
    period: dateRange
      ? {
          type: dateRange.period,
          startDate: formatDateOnly(dateRange.startDate),
          endDate: formatDateOnly(dateRange.endDate),
        }
      : (() => {
          const standaloneStart = parseDateBoundary(req.query.startDate, false);
          const standaloneEnd = parseDateBoundary(req.query.endDate, true);

          if (!standaloneStart && !standaloneEnd) {
            return { type: "all" };
          }

          return {
            type: "custom",
            ...(standaloneStart ? { startDate: formatDateOnly(standaloneStart) } : {}),
            ...(standaloneEnd ? { endDate: formatDateOnly(standaloneEnd) } : {}),
          };
        })(),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const createSalesRecord = asyncHandler(async (req, res) => {
  if (req.body.saleDate) {
    const saleDate = new Date(req.body.saleDate);

    if (Number.isNaN(saleDate.getTime())) {
      res.status(400);
      throw new Error("Choose a valid sale date and time");
    }

    req.body.saleDate = saleDate;
  }

  const payload = buildSalesRecordPayload(req.body, req.user);
  const record = await CrmSalesRecord.create(payload);
  const populated = await CrmSalesRecord.findById(record._id).populate(
    "owner",
    CSR_USER_FIELDS
  );

  res.status(201).json({ record: populated });
});

const formatAuditMoney = (value) => roundMoney(value).toFixed(2);

const describeAuditBooks = (items = []) =>
  items
    .map((item) => {
      const classLabel = item.bookClass || "no class";
      return `${item.title} · ${classLabel} · qty ${item.quantity} · unit ${formatAuditMoney(
        item.price
      )} · discount ${item.discountPercent || 0}% · line ${formatAuditMoney(item.totalPrice)}`;
    })
    .join(" | ");

const pushAuditChange = (changes, field, label, before, after) => {
  const previous = before === undefined || before === null ? "" : String(before);
  const next = after === undefined || after === null ? "" : String(after);

  if (previous !== next) {
    changes.push({ field, label, before: previous, after: next });
  }
};

const collectSalesRecordChanges = (before, after) => {
  const changes = [];

  pushAuditChange(changes, "organizationType", "Customer type", before.organizationType, after.organizationType);
  pushAuditChange(changes, "schoolName", "Name", before.schoolName, after.schoolName);
  pushAuditChange(changes, "location", "Location", before.location, after.location);
  pushAuditChange(
    changes,
    "books",
    "Books",
    describeAuditBooks(before.bookItems),
    describeAuditBooks(after.bookItems)
  );
  pushAuditChange(changes, "quantitySold", "Quantity", before.quantitySold, after.quantitySold);
  pushAuditChange(
    changes,
    "subtotalPrice",
    "Subtotal",
    formatAuditMoney(before.subtotalPrice),
    formatAuditMoney(after.subtotalPrice)
  );
  pushAuditChange(
    changes,
    "discountAmount",
    "Discount",
    formatAuditMoney(before.discountAmount),
    formatAuditMoney(after.discountAmount)
  );
  pushAuditChange(
    changes,
    "totalPrice",
    "Total",
    formatAuditMoney(before.totalPrice),
    formatAuditMoney(after.totalPrice)
  );

  const previousTime = new Date(before.saleDate || before.createdAt).getTime();
  const nextTime = new Date(after.saleDate).getTime();

  if (previousTime !== nextTime) {
    changes.push({
      field: "saleDate",
      label: "Sale date and time",
      before: new Date(previousTime).toISOString(),
      after: new Date(nextTime).toISOString(),
    });
  }

  return changes;
};

const updateSalesRecord = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400);
    throw new Error("Invalid sales record");
  }

  const record = await CrmSalesRecord.findById(req.params.id);

  if (!record) {
    res.status(404);
    throw new Error("Sales record not found");
  }

  const organizationType = req.body.organizationType || record.organizationType || "school";

  if (!ORGANIZATION_TYPES.includes(organizationType)) {
    res.status(400);
    throw new Error("Choose a valid customer type");
  }

  const schoolName = capitalizeWords(req.body.schoolName || "");
  const location = capitalizeWords(req.body.location || "");

  if (!schoolName) {
    res.status(400);
    throw new Error("Name is required");
  }

  if (!location) {
    res.status(400);
    throw new Error("Location is required");
  }

  const submittedItems = Array.isArray(req.body.bookItems) ? req.body.bookItems : [];
  const bookRows = submittedItems.filter((item) => String(item.title || "").trim());

  if (!bookRows.length) {
    res.status(400);
    throw new Error("Add at least one book title");
  }

  if (
    bookRows.some((item) => {
      const quantity = Number(item.quantity);
      const price = Number(item.price);
      return !Number.isFinite(quantity) || quantity < 1 || !Number.isFinite(price) || price < 0;
    })
  ) {
    res.status(400);
    throw new Error("Each book needs a title, a quantity of at least 1, and a valid price");
  }

  const nextSaleDate = new Date(req.body.saleDate);

  if (!req.body.saleDate || Number.isNaN(nextSaleDate.getTime())) {
    res.status(400);
    throw new Error("A valid sale date and time is required");
  }

  const books = buildSalesRecordBookPayload({ ...req.body, bookItems: bookRows });
  const nextBookClass = (books.bookItems[0]?.bookClass || "").trim();
  const before = record.toObject();
  const after = {
    organizationType,
    schoolName,
    location,
    bookItems: books.bookItems,
    quantitySold: books.quantitySold,
    subtotalPrice: books.subtotalPrice,
    discountAmount: books.discountAmount,
    totalPrice: books.totalPrice,
    saleDate: nextSaleDate,
  };
  const changes = collectSalesRecordChanges(before, after);

  if (!changes.length) {
    const unchanged = await CrmSalesRecord.findById(record._id).populate("owner", CSR_USER_FIELDS);
    res.json({
      record: unchanged,
      unchanged: true,
      message: "No changes to save",
    });
    return;
  }

  const [ownerUser, changedByUser] = await Promise.all([
    User.findById(record.owner).select(CSR_USER_FIELDS),
    User.findById(req.user._id).select(CSR_USER_FIELDS),
  ]);

  record.organizationType = organizationType;
  record.schoolName = schoolName;
  record.location = location;
  record.bookTitles = books.bookTitles;
  record.bookItems = books.bookItems;
  record.quantitySold = books.quantitySold;
  record.subtotalPrice = books.subtotalPrice;
  record.discountPercent = books.discountPercent;
  record.discountAmount = books.discountAmount;
  record.totalPrice = books.totalPrice;
  record.bookClass = nextBookClass || undefined;
  record.saleDate = nextSaleDate;
  record.updatedBy = req.user._id;
  await record.save();

  await CrmSalesRecordAuditLog.create({
    salesRecord: record._id,
    schoolName: record.schoolName,
    location: record.location,
    bookTitles: record.bookTitles,
    organizationType: record.organizationType,
    owner: record.owner,
    ownerName: getCsrDisplayName(ownerUser),
    previousSaleDate: before.saleDate || before.createdAt,
    newSaleDate: nextSaleDate,
    changes,
    changedBy: req.user._id,
    changedByName: getCsrDisplayName(changedByUser),
  });

  const populated = await CrmSalesRecord.findById(record._id).populate("owner", CSR_USER_FIELDS);

  res.json({
    record: populated,
    message: "Sales record updated",
  });
});

const describeDeletedSalesRecord = (record) => {
  const saleDate = new Date(record.saleDate || record.createdAt).toISOString();
  const books = describeAuditBooks(record.bookItems);

  return [
    `Customer type: ${record.organizationType || "school"}`,
    `Name: ${record.schoolName || ""}`,
    `Location: ${record.location || ""}`,
    books ? `Books: ${books}` : `Titles: ${record.bookTitles || ""}`,
    `Quantity: ${record.quantitySold ?? 0}`,
    `Subtotal: ${formatAuditMoney(record.subtotalPrice)}`,
    `Discount: ${formatAuditMoney(record.discountAmount)}`,
    `Total: ${formatAuditMoney(record.totalPrice)}`,
    `Sale date: ${saleDate}`,
  ].join(" · ");
};

const deleteSalesRecord = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400);
    throw new Error("Invalid sales record");
  }

  const record = await CrmSalesRecord.findById(req.params.id);

  if (!record) {
    res.status(404);
    throw new Error("Sales record not found");
  }

  const [ownerUser, changedByUser] = await Promise.all([
    User.findById(record.owner).select(CSR_USER_FIELDS),
    User.findById(req.user._id).select(CSR_USER_FIELDS),
  ]);

  const snapshotDate = record.saleDate || record.createdAt;

  await CrmSalesRecordAuditLog.create({
    salesRecord: record._id,
    schoolName: record.schoolName,
    location: record.location,
    bookTitles: record.bookTitles,
    organizationType: record.organizationType,
    owner: record.owner,
    ownerName: getCsrDisplayName(ownerUser),
    previousSaleDate: snapshotDate,
    newSaleDate: snapshotDate,
    changes: [
      {
        field: "deleted",
        label: "Sale deleted",
        before: describeDeletedSalesRecord(record),
        after: "Deleted",
      },
    ],
    changedBy: req.user._id,
    changedByName: getCsrDisplayName(changedByUser),
  });

  await record.deleteOne();

  res.json({ message: "Sales record deleted" });
});

const listSalesRecordAuditLogs = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const filter = {};

  if (req.query.search) {
    const search = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [
      { schoolName: search },
      { location: search },
      { bookTitles: search },
      { ownerName: search },
      { changedByName: search },
      { "changes.label": search },
      { "changes.before": search },
      { "changes.after": search },
    ];
  }

  const [logs, total] = await Promise.all([
    CrmSalesRecordAuditLog.find(filter)
      .populate("changedBy", CSR_USER_FIELDS)
      .populate("owner", CSR_USER_FIELDS)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    CrmSalesRecordAuditLog.countDocuments(filter),
  ]);

  res.json({
    logs,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const buildSurveyUrl = (token) => {
  const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
  return `${clientUrl}/crm/surveys/respond/${token}`;
};

const resolveSurveyCustomerName = (interaction, customerPhoneNumber = "", manualName = "") => {
  const providedName = (manualName || "").trim();

  if (providedName) {
    return providedName;
  }

  const schoolName = (interaction.customer?.schoolName || "").trim();

  if (schoolName) {
    return schoolName;
  }

  const phoneNumber = (
    customerPhoneNumber ||
    interaction.customer?.phoneNumber ||
    ""
  ).trim();

  if (phoneNumber) {
    return phoneNumber;
  }

  return "Customer";
};

const createSurveyDispatch = asyncHandler(async (req, res) => {
  const interaction = await CrmInteraction.findOne({
    _id: req.body.interactionId,
    ...buildInteractionAccessFilter(req.user),
  }).populate("owner", CSR_USER_FIELDS);

  if (!interaction) {
    res.status(404);
    throw new Error("CRM interaction not found");
  }

  const channel = req.body.channel;
  const manualCustomerName = (req.body.customerName || "").trim();
  const customerEmail =
    channel === "Email" ? (req.body.customerEmail || "").trim().toLowerCase() : "";
  const customerPhoneNumber =
    channel === "WhatsApp" || channel === "SMS" || channel === "Manual"
      ? (req.body.customerPhoneNumber || "").trim() || interaction.customer.phoneNumber
      : interaction.customer.phoneNumber;

  if (!manualCustomerName) {
    res.status(400);
    throw new Error("Customer name is required when triggering a survey");
  }

  if (channel === "Email" && !customerEmail) {
    res.status(400);
    throw new Error("Customer email is required when sending a survey by email");
  }

  if ((channel === "WhatsApp" || channel === "SMS") && !customerPhoneNumber) {
    res.status(400);
    throw new Error("Customer phone number is required for WhatsApp and SMS survey sends");
  }

  const token = crypto.randomBytes(18).toString("hex");
  const customerName = resolveSurveyCustomerName(
    interaction,
    customerPhoneNumber,
    manualCustomerName
  );
  const dispatch = await SurveyDispatch.create({
    interaction: interaction._id,
    customerName,
    customerPhoneNumber,
    customerEmail,
    channel,
    message: (req.body.message || "").trim(),
    token,
    surveyUrl: buildSurveyUrl(token),
    status: channel === "Email" || channel === "SMS" ? "pending" : "sent",
    sentBy: req.user._id,
  });

  let emailDelivery = {
    sent: false,
  };
  let smsDelivery = {
    sent: false,
  };

  if (channel === "Email") {
    try {
      const emailResult = await sendSurveyEmail({ dispatch, interaction });
      dispatch.status = "sent";
      dispatch.sentAt = new Date();
      await dispatch.save();
      emailDelivery = {
        messageId: emailResult.messageId,
        sent: true,
      };
    } catch (error) {
      error.statusCode = error.statusCode || 502;
      error.message = `Failed to send survey email: ${error.message}`;
      throw error;
    }
  }

  if (channel === "SMS") {
    try {
      const smsResult = await sendSurveySms({ dispatch });
      dispatch.status = "sent";
      dispatch.sentAt = new Date();
      await dispatch.save();
      smsDelivery = {
        messageId: smsResult.messageId,
        sent: true,
      };
    } catch (error) {
      console.error("[crm] Survey SMS send failed", {
        dispatchId: dispatch._id?.toString(),
        phoneNumber: customerPhoneNumber,
        message: error.message,
      });
      error.statusCode = error.statusCode || 502;
      error.message = `Failed to send survey SMS: ${error.message}`;
      throw error;
    }
  }

  const populated = await SurveyDispatch.findById(dispatch._id)
    .populate({
      path: "interaction",
      populate: { path: "owner", select: CSR_USER_FIELDS },
    })
    .populate("sentBy", CSR_USER_FIELDS);

  res.status(201).json({ dispatch: populated, email: emailDelivery, sms: smsDelivery });
});

const sendSurveyReminder = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(404);
    throw new Error("Survey dispatch not found");
  }

  const dispatch = await SurveyDispatch.findById(req.params.id);

  if (!dispatch) {
    res.status(404);
    throw new Error("Survey dispatch not found");
  }

  const interaction = await CrmInteraction.findOne({
    _id: dispatch.interaction,
    ...buildInteractionAccessFilter(req.user),
  });

  if (!interaction) {
    res.status(404);
    throw new Error("Survey dispatch not found");
  }

  if (dispatch.status === "responded") {
    res.status(400);
    throw new Error("This survey has already been completed");
  }

  if (dispatch.reminderSentAt) {
    res.status(400);
    throw new Error("A reminder has already been sent for this survey");
  }

  const customerPhoneNumber =
    (req.body.customerPhoneNumber || "").trim() ||
    dispatch.customerPhoneNumber?.trim() ||
    interaction.customer?.phoneNumber?.trim();

  if (!customerPhoneNumber) {
    res.status(400);
    throw new Error("Customer phone number is required to send an SMS reminder");
  }

  const dispatchForSms = dispatch.toObject();
  dispatchForSms.customerPhoneNumber = customerPhoneNumber;

  try {
    const smsResult = await sendSurveyReminderSms({ dispatch: dispatchForSms });
    dispatch.reminderSentAt = new Date();
    dispatch.reminderSentBy = req.user._id;
    await dispatch.save();

    res.json({
      sms: {
        messageId: smsResult.messageId,
        sent: true,
      },
      reminderSentAt: dispatch.reminderSentAt,
    });
  } catch (error) {
    console.error("[crm] Survey reminder SMS send failed", {
      dispatchId: dispatch._id?.toString(),
      phoneNumber: customerPhoneNumber,
      message: error.message,
    });
    error.statusCode = error.statusCode || 502;
    error.message = `Failed to send survey reminder SMS: ${error.message}`;
    throw error;
  }
});

const listSurveyDispatches = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const interactionFilter = buildInteractionAccessFilter(req.user);

  const interactionIds = await CrmInteraction.find(interactionFilter).distinct("_id");
  const filter = { interaction: { $in: interactionIds } };

  if (req.query.channel) {
    filter.channel = req.query.channel;
  }

  if (req.query.status) {
    filter.status = req.query.status;
  }

  if (req.query.interactionId) {
    if (!interactionIds.some((id) => id.toString() === req.query.interactionId)) {
      return res.json({
        dispatches: [],
        pagination: {
          page,
          limit,
          total: 0,
          pages: 1,
        },
      });
    }

    filter.interaction = req.query.interactionId;
  }

  if (req.query.search) {
    const search = req.query.search.trim();
    filter.$or = [
      { customerName: new RegExp(search, "i") },
      { customerPhoneNumber: new RegExp(search, "i") },
      { customerEmail: new RegExp(search, "i") },
    ];
  }

  const [dispatches, total] = await Promise.all([
    SurveyDispatch.find(filter)
      .populate({
        path: "interaction",
        populate: { path: "owner", select: CSR_USER_FIELDS },
      })
      .populate("sentBy", CSR_USER_FIELDS)
      .sort({ sentAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    SurveyDispatch.countDocuments(filter),
  ]);

  res.json({
    dispatches,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const listSurveyResponses = asyncHandler(async (req, res) => {
  const { limit, page, skip } = parsePagination(req.query);
  const baseFilter = {
    status: "responded",
    "response.respondedAt": { $exists: true },
  };
  const filter = { ...baseFilter };

  if (req.query.search) {
    const search = req.query.search.trim();
    filter.$or = [
      { customerName: new RegExp(search, "i") },
      { customerPhoneNumber: new RegExp(search, "i") },
      { customerEmail: new RegExp(search, "i") },
      { "response.feedback": new RegExp(search, "i") },
    ];
  }

  const [responses, total, summaryRows] = await Promise.all([
    SurveyDispatch.find(filter)
      .populate({
        path: "interaction",
        populate: [
          { path: "owner", select: CSR_USER_FIELDS },
          { path: "salesRep", select: "name state location" },
        ],
      })
      .populate("sentBy", CSR_USER_FIELDS)
      .sort({ "response.respondedAt": -1 })
      .skip(skip)
      .limit(limit),
    SurveyDispatch.countDocuments(filter),
    SurveyDispatch.aggregate([
      { $match: baseFilter },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          avgService: { $avg: "$response.serviceRating" },
          avgMarketer: { $avg: "$response.marketerRating" },
          avgCsr: { $avg: "$response.csrRating" },
          avgResolution: { $avg: "$response.resolutionRating" },
          avgRecommend: { $avg: "$response.recommendRating" },
        },
      },
    ]),
  ]);

  const summary = summaryRows[0] || {
    total: 0,
    avgService: 0,
    avgMarketer: 0,
    avgCsr: 0,
    avgResolution: 0,
    avgRecommend: 0,
  };

  res.json({
    responses,
    summary: {
      total: summary.total,
      avgService: Number(summary.avgService?.toFixed(1) || 0),
      avgMarketer: Number(summary.avgMarketer?.toFixed(1) || 0),
      avgCsr: Number(summary.avgCsr?.toFixed(1) || 0),
      avgResolution: Number(summary.avgResolution?.toFixed(1) || 0),
      avgRecommend: Number(summary.avgRecommend?.toFixed(1) || 0),
    },
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
    },
  });
});

const getPublicSurvey = asyncHandler(async (req, res) => {
  const dispatch = await SurveyDispatch.findOne({ token: req.params.token }).populate({
    path: "interaction",
    populate: [
      { path: "owner", select: "name csrDisplayName" },
      { path: "salesRep", select: "name" },
    ],
  });

  if (!dispatch) {
    res.status(404);
    throw new Error("Survey not found");
  }

  const marketerName = dispatch.interaction?.salesRep?.name;
  const csrName = getCsrDisplayName(dispatch.interaction?.owner);
  const marketerLabel = marketerName
    ? `How would you rate the marketer (${marketerName}) who attended to you?`
    : "How would you rate the marketer who attended to you?";
  const csrLabel = csrName
    ? `How would you rate the CSR (${csrName}) who handled your call?`
    : "How would you rate the CSR who handled your call?";

  res.json({
    survey: {
      customerName: dispatch.customerName,
      schoolName: dispatch.interaction?.customer?.schoolName || dispatch.customerName,
      marketerName: marketerName || null,
      csrName: csrName || null,
      status: dispatch.status,
      responded: Boolean(dispatch.response?.respondedAt),
      questions: [
        "How satisfied were you with our service?",
        csrLabel,
        "How satisfied are you with the resolution provided?",
        "How likely are you to recommend Accessible Publishers Ltd?",
        marketerLabel,
      ],
    },
  });
});

const submitPublicSurveyResponse = asyncHandler(async (req, res) => {
  const dispatch = await SurveyDispatch.findOne({ token: req.params.token });

  if (!dispatch) {
    res.status(404);
    throw new Error("Survey not found");
  }

  dispatch.response = {
    serviceRating: Number(req.body.serviceRating),
    marketerRating: Number(req.body.marketerRating),
    csrRating: Number(req.body.csrRating),
    resolutionRating: Number(req.body.resolutionRating),
    recommendRating: Number(req.body.recommendRating),
    feedback: (req.body.feedback || "").trim(),
    respondedAt: new Date(),
  };
  dispatch.status = "responded";
  await dispatch.save();

  res.json({ message: "Survey submitted successfully" });
});

const getDashboardSummary = asyncHandler(async (req, res) => {
  const dateRange = parseDashboardDateRange(req.query);
  const accessFilter = buildInteractionAccessFilter(req.user);
  const filter = applyDateRange(accessFilter, "dateOfContact", dateRange);
  const salesRecordFilter = applyDateRange(
    buildSalesRecordAccessFilter(req.user),
    "saleDate",
    dateRange
  );
  const interactionIds = await CrmInteraction.find(accessFilter).distinct("_id");
  const surveyFilter = {
    interaction: { $in: interactionIds },
  };

  if (dateRange) {
    surveyFilter.createdAt = {
      $gte: dateRange.startDate,
      $lte: dateRange.endDate,
    };
  }

  const pendingFilter = { ...filter, status: "pending" };

  const [
    totalContacts,
    directionBreakdown,
    unresolvedCount,
    pendingInteractions,
    surveysSent,
    totalSalesRecords,
    salesRecordTotals,
  ] = await Promise.all([
    CrmInteraction.countDocuments(filter),
    CrmInteraction.aggregate([
      { $match: filter },
      { $group: { _id: "$direction", count: { $sum: 1 } } },
    ]),
    CrmInteraction.countDocuments({ ...filter, status: "unresolved" }),
    CrmInteraction.find(pendingFilter)
      .populate("owner", CSR_USER_FIELDS)
      .populate("salesRep", "name state location")
      .sort({ dateOfContact: -1, createdAt: -1 }),
    SurveyDispatch.countDocuments(surveyFilter),
    CrmSalesRecord.countDocuments(salesRecordFilter),
    CrmSalesRecord.aggregate([
      { $match: salesRecordFilter },
      {
        $group: {
          _id: null,
          totalBooksSold: { $sum: "$quantitySold" },
          totalSalesValue: { $sum: "$totalPrice" },
        },
      },
    ]),
  ]);

  const pendingRequests = pendingInteractions.length;

  const directionCounts = mapDirectionCounts(directionBreakdown);

  const recentInteractions = await CrmInteraction.find(filter)
    .populate("owner", CSR_USER_FIELDS)
    .populate("salesRep", "name state location")
    .sort({ dateOfContact: -1, createdAt: -1 })
    .limit(5);

  res.json({
    summary: {
      totalContacts,
      inboundCount: directionCounts.inbound || 0,
      outboundCount: directionCounts.outbound || 0,
      whatsappCount: directionCounts.whatsapp || 0,
      smsCount: directionCounts.sms || 0,
      inboundFollowUpCount: directionCounts.inboundFollowUp || 0,
      outboundFollowUpCount: directionCounts.outboundFollowUp || 0,
      hoaxCount: directionCounts.hoax || 0,
      unresolvedCount,
      pendingRequests,
      surveysSent,
      totalSalesRecords,
      totalBooksSold: salesRecordTotals[0]?.totalBooksSold || 0,
      totalSalesValue: salesRecordTotals[0]?.totalSalesValue || 0,
    },
    period: dateRange
      ? {
          type: dateRange.period,
          startDate: formatDateOnly(dateRange.startDate),
          endDate: formatDateOnly(dateRange.endDate),
        }
      : { type: "all" },
    recentInteractions,
    pendingInteractions,
  });
});

const buildReportsInteractionFilter = (query, user) => {
  const dateRange = parseDashboardDateRange(query);
  const accessFilter = buildInteractionAccessFilter(user);
  let filter = applyDateRange(accessFilter, "dateOfContact", dateRange);

  if (
    query.owner &&
    canManageAllCrmRecords(user) &&
    mongoose.Types.ObjectId.isValid(query.owner)
  ) {
    filter = { ...filter, owner: new mongoose.Types.ObjectId(query.owner) };
  }

  return { dateRange, filter };
};

const buildReportsSurveyFilter = (interactionIds, dateRange) => {
  const surveyFilter = {
    interaction: { $in: interactionIds },
  };

  if (dateRange) {
    surveyFilter.createdAt = {
      $gte: dateRange.startDate,
      $lte: dateRange.endDate,
    };
  }

  return surveyFilter;
};

const attachUserNameFields = (asField) => [
  {
    $lookup: {
      from: "users",
      localField: "_id",
      foreignField: "_id",
      as: asField,
    },
  },
  {
    $addFields: {
      staffId: { $ifNull: [{ $arrayElemAt: [`$${asField}.staffId`, 0] }, ""] },
      name: {
        $ifNull: [
          { $arrayElemAt: [`$${asField}.csrDisplayName`, 0] },
          { $ifNull: [{ $arrayElemAt: [`$${asField}.name`, 0] }, "Unknown CSR"] },
        ],
      },
    },
  },
  {
    $project: {
      [asField]: 0,
    },
  },
];

const mergeCsrPerformanceRows = (...sources) => {
  const merged = new Map();

  const ensureRow = (id, seed = {}) => {
    const key = id?.toString?.() || "unknown";
    if (!merged.has(key)) {
      merged.set(key, {
        _id: id,
        name: "Unknown CSR",
        staffId: "",
        totalTickets: 0,
        resolved: 0,
        unresolved: 0,
        pending: 0,
        inbound: 0,
        outbound: 0,
        whatsapp: 0,
        sms: 0,
        inboundFollowUp: 0,
        outboundFollowUp: 0,
        hoax: 0,
        enquiries: 0,
        complaints: 0,
        requests: 0,
        otherCategories: 0,
        surveysSent: 0,
        surveysResponded: 0,
        avgCsrRating: null,
        avgResolutionRating: null,
        salesRecords: 0,
        booksSold: 0,
        salesValue: 0,
        ...seed,
      });
    }
    return merged.get(key);
  };

  sources.forEach((rows) => {
    rows.forEach((row) => {
      const entry = ensureRow(row._id, {
        name: row.name,
        staffId: row.staffId,
      });
      Object.assign(entry, row);
    });
  });

  return Array.from(merged.values())
    .map((row) => ({
      ...row,
      resolutionRate: calcResolutionRate(row.resolved, row.unresolved, row.pending),
      surveyResponseRate: row.surveysSent
        ? Math.round((row.surveysResponded / row.surveysSent) * 100)
        : 0,
      avgCsrRating:
        row.avgCsrRating === null || row.avgCsrRating === undefined
          ? null
          : Number(row.avgCsrRating.toFixed(1)),
      avgResolutionRating:
        row.avgResolutionRating === null || row.avgResolutionRating === undefined
          ? null
          : Number(row.avgResolutionRating.toFixed(1)),
      salesValue: roundMoney(row.salesValue),
    }))
    .sort((left, right) => right.totalTickets - left.totalTickets);
};

const getReportsSummary = asyncHandler(async (req, res) => {
  const { dateRange, filter } = buildReportsInteractionFilter(req.query, req.user);
  const interactionIds = await CrmInteraction.find(filter).distinct("_id");
  const surveyFilter = buildReportsSurveyFilter(interactionIds, dateRange);
  const salesRecordFilter = applyDateRange(
    buildSalesRecordAccessFilter(req.user),
    "saleDate",
    dateRange
  );

  if (
    req.query.owner &&
    canManageAllCrmRecords(req.user) &&
    mongoose.Types.ObjectId.isValid(req.query.owner)
  ) {
    salesRecordFilter.owner = new mongoose.Types.ObjectId(req.query.owner);
  }

  const [
    byDirection,
    byCategory,
    byState,
    byStatus,
    byOwner,
    bySalesRep,
    surveys,
    ticketMetricsByOwner,
    surveyMetricsBySender,
    surveyMetricsByTicketOwner,
    salesMetricsByOwner,
    overviewCounts,
    salesOverview,
  ] = await Promise.all([
    CrmInteraction.aggregate([
      { $match: filter },
      { $group: { _id: "$direction", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    CrmInteraction.aggregate([
      { $match: filter },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    CrmInteraction.aggregate([
      { $match: filter },
      { $group: { _id: "$customer.state", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    CrmInteraction.aggregate([
      { $match: filter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    CrmInteraction.aggregate([
      { $match: filter },
      { $group: { _id: "$owner", count: { $sum: 1 } } },
      ...attachUserNameFields("owner"),
      { $sort: { count: -1 } },
    ]),
    CrmInteraction.aggregate([
      { $match: { ...filter, salesRep: { $ne: null } } },
      {
        $group: {
          _id: "$salesRep",
          count: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: "salesreps",
          localField: "_id",
          foreignField: "_id",
          as: "salesRep",
        },
      },
      {
        $project: {
          count: 1,
          name: {
            $ifNull: [{ $arrayElemAt: ["$salesRep.name", 0] }, "Unassigned sales rep"],
          },
        },
      },
      { $sort: { count: -1 } },
    ]),
    SurveyDispatch.aggregate([
      { $match: surveyFilter },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]),
    CrmInteraction.aggregate([
      { $match: filter },
      {
        $group: {
          _id: "$owner",
          totalTickets: { $sum: 1 },
          resolved: { $sum: { $cond: [{ $eq: ["$status", "resolved"] }, 1, 0] } },
          unresolved: { $sum: { $cond: [{ $eq: ["$status", "unresolved"] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
          ...buildDirectionCountFields(),
          enquiries: { $sum: { $cond: [{ $eq: ["$category", "enquiry"] }, 1, 0] } },
          complaints: { $sum: { $cond: [{ $eq: ["$category", "complaint"] }, 1, 0] } },
          requests: { $sum: { $cond: [{ $eq: ["$category", "request"] }, 1, 0] } },
          otherCategories: {
            $sum: {
              $cond: [
                {
                  $in: [
                    "$category",
                    ["enquiry", "complaint", "request"],
                  ],
                },
                0,
                1,
              ],
            },
          },
        },
      },
      ...attachUserNameFields("owner"),
    ]),
    SurveyDispatch.aggregate([
      { $match: surveyFilter },
      {
        $group: {
          _id: "$sentBy",
          surveysSent: { $sum: 1 },
          surveysResponded: {
            $sum: { $cond: [{ $eq: ["$status", "responded"] }, 1, 0] },
          },
        },
      },
      ...attachUserNameFields("sender"),
    ]),
    SurveyDispatch.aggregate([
      { $match: { ...surveyFilter, status: "responded" } },
      {
        $lookup: {
          from: "crminteractions",
          localField: "interaction",
          foreignField: "_id",
          as: "interaction",
        },
      },
      { $unwind: "$interaction" },
      {
        $group: {
          _id: "$interaction.owner",
          avgCsrRating: { $avg: "$response.csrRating" },
          avgResolutionRating: { $avg: "$response.resolutionRating" },
        },
      },
      ...attachUserNameFields("owner"),
    ]),
    CrmSalesRecord.aggregate([
      { $match: salesRecordFilter },
      {
        $group: {
          _id: "$owner",
          salesRecords: { $sum: 1 },
          booksSold: { $sum: "$quantitySold" },
          salesValue: { $sum: "$totalPrice" },
        },
      },
      ...attachUserNameFields("owner"),
    ]),
    CrmInteraction.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalTickets: { $sum: 1 },
          resolved: { $sum: { $cond: [{ $eq: ["$status", "resolved"] }, 1, 0] } },
          unresolved: { $sum: { $cond: [{ $eq: ["$status", "unresolved"] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
          ...buildDirectionCountFields(),
          pendingRequests: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$category", "request"] },
                    { $eq: ["$status", "unresolved"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    CrmSalesRecord.aggregate([
      { $match: salesRecordFilter },
      {
        $group: {
          _id: null,
          salesRecords: { $sum: 1 },
          booksSold: { $sum: "$quantitySold" },
          salesValue: { $sum: "$totalPrice" },
        },
      },
    ]),
  ]);

  const [surveyBySender, surveyByTicketOwner] = await Promise.all([
    SurveyDispatch.aggregate([
      { $match: surveyFilter },
      {
        $group: {
          _id: "$sentBy",
          count: { $sum: 1 },
        },
      },
      ...attachUserNameFields("sender"),
      { $sort: { count: -1 } },
    ]),
    SurveyDispatch.aggregate([
      { $match: surveyFilter },
      {
        $lookup: {
          from: "crminteractions",
          localField: "interaction",
          foreignField: "_id",
          as: "interaction",
        },
      },
      { $unwind: "$interaction" },
      {
        $group: {
          _id: "$interaction.owner",
          count: { $sum: 1 },
        },
      },
      ...attachUserNameFields("owner"),
      { $sort: { count: -1 } },
    ]),
  ]);

  const surveySent = surveys.reduce((sum, item) => sum + item.count, 0);
  const surveyResponded =
    surveys.find((item) => item._id === "responded")?.count || 0;
  const overviewRow = overviewCounts[0] || {
    totalTickets: 0,
    resolved: 0,
    unresolved: 0,
    pending: 0,
    inbound: 0,
    outbound: 0,
    whatsapp: 0,
    sms: 0,
    inboundFollowUp: 0,
    outboundFollowUp: 0,
    hoax: 0,
    pendingRequests: 0,
  };
  const salesRow = salesOverview[0] || {
    salesRecords: 0,
    booksSold: 0,
    salesValue: 0,
  };

  const csrPerformance = mergeCsrPerformanceRows(
    ticketMetricsByOwner,
    surveyMetricsBySender,
    surveyMetricsByTicketOwner,
    salesMetricsByOwner
  );

  res.json({
    period: dateRange
      ? {
          type: dateRange.period,
          startDate: formatDateOnly(dateRange.startDate),
          endDate: formatDateOnly(dateRange.endDate),
        }
      : { type: "all" },
    reports: {
      overview: {
        totalTickets: overviewRow.totalTickets,
        resolved: overviewRow.resolved,
        unresolved: overviewRow.unresolved,
        pending: overviewRow.pending,
        pendingRequests: overviewRow.pendingRequests,
        inbound: overviewRow.inbound,
        outbound: overviewRow.outbound,
        whatsapp: overviewRow.whatsapp,
        sms: overviewRow.sms,
        inboundFollowUp: overviewRow.inboundFollowUp,
        outboundFollowUp: overviewRow.outboundFollowUp,
        hoax: overviewRow.hoax,
        resolutionRate: calcResolutionRate(
          overviewRow.resolved,
          overviewRow.unresolved,
          overviewRow.pending
        ),
        surveySent,
        surveyResponded,
        surveyResponseRate: surveySent
          ? Math.round((surveyResponded / surveySent) * 100)
          : 0,
        salesRecords: salesRow.salesRecords,
        booksSold: salesRow.booksSold,
        salesValue: roundMoney(salesRow.salesValue),
      },
      csrPerformance,
      byDirection,
      byCategory,
      byState,
      byStatus,
      byOwner,
      bySalesRep,
      surveyBySender,
      surveyByTicketOwner,
      surveySent,
      surveyResponded,
      surveyResponseRate: surveySent ? Math.round((surveyResponded / surveySent) * 100) : 0,
    },
  });
});

module.exports = {
  createBookshop,
  createCountry,
  createIndividual,
  createInteraction,
  createSalesRecord,
  createSalesRep,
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
  listBookshops,
  listCountries,
  listIndividuals,
  listCustomers,
  listInteractions,
  listSalesRecordAuditLogs,
  listSalesRecords,
  listSalesReps,
  listSchools,
  listSurveyDispatches,
  listSurveyResponses,
  sendSurveyReminder,
  submitPublicSurveyResponse,
  updateInteraction,
  updateSalesRecord,
  updateSalesRep,
};

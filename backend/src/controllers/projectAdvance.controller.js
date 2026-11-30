const PaGroup = require("../models/PaGroup");
const PaPointAward = require("../models/PaPointAward");
const PaProgress = require("../models/PaProgress");
const User = require("../models/User");
const {
  deleteAsset,
  hasCloudinaryConfig,
  uploadBuffer,
} = require("../config/cloudinary");
const {
  sendReceiptApprovedEmails,
  sendReceiptPostedEmails,
} = require("../mailtrap/email");
const {
  GROUP_KEYS,
  MAX_MEMBERS_PER_GROUP,
  groupNameForKey,
} = require("../constants/projectAdvance");
const asyncHandler = require("../utils/asyncHandler");

let groupsEnsured = false;
let seedPromise = null;

const httpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const isAdminUser = (user) => user?.role === "admin";
const isMonitorRole = (user) => user?.role === "admin" || user?.role === "hr";
const isAccountOfficer = (user) => user?.role === "accountOfficer";

const clientBaseUrl = () =>
  (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");

const loadActiveUsersByRole = (role) =>
  User.find({ role, isActive: true }).select("name email");

const notifyReceiptPosted = async ({
  authorName,
  groupName,
  body,
  amount,
  receiptUrl,
  postedByName = "",
}) => {
  try {
    const officers = await loadActiveUsersByRole("accountOfficer");
    if (!officers.length) {
      return;
    }

    await sendReceiptPostedEmails({
      recipients: officers,
      authorName,
      groupName,
      body,
      amount,
      receiptUrl,
      postedByName,
      reviewUrl: `${clientBaseUrl()}/account-officer`,
    });
  } catch (error) {
    console.error("Project ADVANCE receipt notification failed:", error.message);
  }
};

const notifyReceiptApproved = async ({
  authorName,
  groupName,
  officerName,
  note,
}) => {
  try {
    const hrUsers = await loadActiveUsersByRole("hr");
    if (!hrUsers.length) {
      return;
    }

    await sendReceiptApprovedEmails({
      recipients: hrUsers,
      authorName,
      groupName,
      officerName,
      note,
      reviewUrl: `${clientBaseUrl()}/hr/project-advance`,
    });
  } catch (error) {
    console.error("Project ADVANCE approval notification failed:", error.message);
  }
};

const serializeMember = (member) => ({
  user: member.user?._id || member.user,
  name: member.name,
  department: member.department || "",
  position: member.position || "",
  joinedAt: member.joinedAt,
  isTeamLead: Boolean(member.isTeamLead),
});

const buildMemberFromUser = (user, { isTeamLead = false } = {}) => ({
  user: user._id,
  name: user.name,
  department: user.department || "",
  position: user.position || "",
  joinedAt: new Date(),
  isTeamLead: Boolean(isTeamLead),
});

const getAssignedUserIds = async () => {
  const groups = await PaGroup.find().select("members.user");
  const ids = new Set();

  for (const group of groups) {
    for (const member of group.members || []) {
      const userId = member?.user?._id || member?.user;
      if (userId) {
        ids.add(String(userId));
      }
    }
  }

  return ids;
};

const loadAssignableStaff = async (existingGroups = null) => {
  const assignedIds = existingGroups
    ? (() => {
        const ids = new Set();
        for (const group of existingGroups) {
          for (const member of group.members || []) {
            const userId = member?.user?._id || member?.user;
            if (userId) {
              ids.add(String(userId));
            }
          }
        }
        return ids;
      })()
    : await getAssignedUserIds();
  const users = await User.find({
    isActive: true,
  })
    .select("name department position staffId role")
    .sort({ name: 1 });

  return users
    .filter((user) => !assignedIds.has(String(user._id)))
    .map((user) => ({
      _id: user._id,
      name: user.name,
      department: user.department || "",
      position: user.position || "",
      staffId: user.staffId || "",
      role: user.role || "staff",
    }));
};

const addUserToGroup = async (group, user, { isTeamLead = false } = {}) => {
  if (group.members.length >= MAX_MEMBERS_PER_GROUP) {
    throw httpError(
      400,
      `${group.name} is full (maximum ${MAX_MEMBERS_PER_GROUP} staff)`
    );
  }

  const alreadyInGroup = group.members.some(
    (member) => String(member.user) === String(user._id)
  );
  if (alreadyInGroup) {
    throw httpError(400, `${user.name} is already in ${group.name}`);
  }

  if (isTeamLead) {
    group.members.forEach((member) => {
      member.isTeamLead = false;
    });
  }

  group.members.push(buildMemberFromUser(user, { isTeamLead }));
  await group.save();
  return group;
};

const progressSalesName = (progress) =>
  progress?.salesByName || progress?.authorName || "Unknown";

const serializeProgress = (item) => {
  const doc = item.toObject ? item.toObject() : item;

  return {
    _id: doc._id,
    group: doc.group?._id || doc.group,
    groupKey: doc.group?.key,
    groupName: doc.group?.name,
    author: doc.author?._id || doc.author,
    authorName: doc.authorName,
    salesBy: doc.salesBy?._id || doc.salesBy || doc.author?._id || doc.author,
    salesByName:
      doc.salesByName ||
      doc.authorName ||
      "",
    body: doc.body,
    amount: Number(doc.amount) || 0,
    receiptUrl: doc.receiptUrl || null,
    receiptStatus: doc.receiptStatus || "none",
    reviewedBy: doc.reviewedBy?._id || doc.reviewedBy || null,
    reviewedByName: doc.reviewedByName || "",
    reviewedAt: doc.reviewedAt || null,
    reviewNote: doc.reviewNote || "",
    accountReviewedBy: doc.accountReviewedBy?._id || doc.accountReviewedBy || null,
    accountReviewedByName: doc.accountReviewedByName || "",
    accountReviewedAt: doc.accountReviewedAt || null,
    accountReviewNote: doc.accountReviewNote || "",
    pointsAwarded: doc.pointsAwarded || 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

const serializePointAward = (item) => {
  const doc = item.toObject ? item.toObject() : item;

  return {
    _id: doc._id,
    group: doc.group?._id || doc.group,
    groupKey: doc.group?.key,
    groupName: doc.group?.name,
    points: doc.points,
    note: doc.note || "",
    progress: doc.progress?._id || doc.progress || null,
    awardedBy: doc.awardedBy?._id || doc.awardedBy,
    awardedByName: doc.awardedByName,
    createdAt: doc.createdAt,
  };
};

const summarizeGroup = (group, updates = [], pointAwards = []) => ({
  _id: group._id,
  key: group.key,
  name: group.name,
  headcount: group.members.length,
  totalPoints: group.totalPoints || 0,
  isFull: group.members.length >= MAX_MEMBERS_PER_GROUP,
  members: group.members.map(serializeMember),
  updates: updates.map(serializeProgress),
  pointAwards: pointAwards.map(serializePointAward),
});

const isLinkedMember = (member) => {
  const userId = member?.user?._id || member?.user;
  return Boolean(userId);
};

const ensureGroupsSeeded = async () => {
  if (groupsEnsured) {
    return;
  }

  if (!seedPromise) {
    seedPromise = (async () => {
      // One-time wipe of allocation-sheet / demo members from the old PA setup.
      await PaGroup.collection.updateMany(
        { membersReset: { $ne: "self-join-v1" } },
        { $set: { members: [], membersReset: "self-join-v1" } }
      );

      for (const key of GROUP_KEYS) {
        let group = await PaGroup.findOneAndUpdate(
          { key },
          {
            $setOnInsert: {
              name: groupNameForKey(key),
              members: [],
              totalPoints: 0,
              membersReset: "self-join-v1",
            },
          },
          { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
        );

        if (group.name !== groupNameForKey(key)) {
          group.name = groupNameForKey(key);
        }

        if (typeof group.totalPoints !== "number") {
          group.totalPoints = 0;
        }

        const linkedMembers = (group.members || []).filter(isLinkedMember);

        if (linkedMembers.length !== (group.members || []).length) {
          group.members = linkedMembers;
        }

        if (group.isModified()) {
          await group.save();
        }
      }

      groupsEnsured = true;
    })().finally(() => {
      seedPromise = null;
    });
  }

  await seedPromise;
};

const loadProgressStatsForGroups = async (groupIds) => {
  if (!groupIds.length) {
    return new Map();
  }

  const rows = await PaProgress.aggregate([
    { $match: { group: { $in: groupIds } } },
    {
      $group: {
        _id: "$group",
        updateCount: { $sum: 1 },
        recordedTotal: { $sum: { $ifNull: ["$amount", 0] } },
        pendingReceiptCount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$receiptStatus", "pending"] },
                  { $gt: [{ $strLenCP: { $ifNull: ["$receiptUrl", ""] } }, 0] },
                ],
              },
              1,
              0,
            ],
          },
        },
        awaitingPointsCount: {
          $sum: {
            $cond: [{ $eq: ["$receiptStatus", "accountApproved"] }, 1, 0],
          },
        },
        latestUpdateAt: { $max: "$createdAt" },
      },
    },
  ]);

  return new Map(rows.map((row) => [String(row._id), row]));
};

const findGroupForUser = async (userId) => {
  await ensureGroupsSeeded();
  return PaGroup.findOne({ "members.user": userId });
};

const loadUpdatesForGroup = async (groupId, limit = 100) =>
  PaProgress.find({ group: groupId }).sort({ createdAt: -1 }).limit(limit);

const loadPointAwardsForGroup = async (groupId, limit = 50) =>
  PaPointAward.find({ group: groupId }).sort({ createdAt: -1 }).limit(limit);

const getMyWorkspace = asyncHandler(async (req, res) => {
  await ensureGroupsSeeded();

  const groups = await PaGroup.find().sort({ key: 1 });
  const myGroup = groups.find((group) =>
    group.members.some((member) => String(member.user) === String(req.user._id))
  );

  let updates = [];
  let pointAwards = [];
  if (myGroup) {
    [updates, pointAwards] = await Promise.all([
      loadUpdatesForGroup(myGroup._id),
      loadPointAwardsForGroup(myGroup._id),
    ]);
  }

  res.json({
    maxMembers: MAX_MEMBERS_PER_GROUP,
    myGroup: myGroup ? summarizeGroup(myGroup, updates, pointAwards) : null,
    groups: groups.map((group) => ({
      _id: group._id,
      key: group.key,
      name: group.name,
      isFull: group.members.length >= MAX_MEMBERS_PER_GROUP,
    })),
  });
});

const joinGroup = asyncHandler(async (req, res) => {
  await ensureGroupsSeeded();

  const groupKey = String(req.body.groupKey || "")
    .trim()
    .toUpperCase();

  if (!GROUP_KEYS.includes(groupKey)) {
    throw httpError(400, "Select a valid group from A to M");
  }

  const existing = await findGroupForUser(req.user._id);
  if (existing) {
    throw httpError(
      400,
      `You already joined ${existing.name}. You can only belong to one group.`
    );
  }

  const group = await PaGroup.findOne({ key: groupKey });
  if (!group) {
    throw httpError(404, "Group not found");
  }

  await addUserToGroup(group, req.user);

  res.status(201).json({
    message: `You joined ${group.name}`,
    myGroup: summarizeGroup(group, [], []),
  });
});

const leaveGroup = asyncHandler(async (req, res) => {
  await ensureGroupsSeeded();

  const current = await findGroupForUser(req.user._id);
  if (!current) {
    throw httpError(400, "You are not in a Project ADVANCE group");
  }

  const groupName = current.name;
  current.members = current.members.filter(
    (entry) => String(entry.user) !== String(req.user._id)
  );
  await current.save();

  res.json({
    message: `You left ${groupName}. You can join another group.`,
  });
});

const switchGroup = asyncHandler(async (req, res) => {
  await ensureGroupsSeeded();

  const groupKey = String(req.body.groupKey || "")
    .trim()
    .toUpperCase();

  if (!GROUP_KEYS.includes(groupKey)) {
    throw httpError(400, "Select a valid group from A to M");
  }

  const current = await findGroupForUser(req.user._id);
  if (!current) {
    throw httpError(400, "Join a Project ADVANCE group before switching");
  }

  if (current.key === groupKey) {
    throw httpError(400, `You are already in ${current.name}`);
  }

  const next = await PaGroup.findOne({ key: groupKey });
  if (!next) {
    throw httpError(404, "Group not found");
  }

  if (next.members.length >= MAX_MEMBERS_PER_GROUP) {
    throw httpError(
      400,
      `${next.name} is full (maximum ${MAX_MEMBERS_PER_GROUP} staff)`
    );
  }

  const previousName = current.name;
  const previousMember = current.members.find(
    (entry) => String(entry.user) === String(req.user._id)
  );
  current.members = current.members.filter(
    (entry) => String(entry.user) !== String(req.user._id)
  );
  await current.save();

  try {
    await addUserToGroup(next, req.user);
  } catch (error) {
    if (previousMember) {
      current.members.push({
        user: previousMember.user,
        name: previousMember.name,
        department: previousMember.department,
        position: previousMember.position,
        joinedAt: previousMember.joinedAt,
        isTeamLead: previousMember.isTeamLead,
      });
      await current.save();
    }
    throw error;
  }

  const [updates, pointAwards] = await Promise.all([
    loadUpdatesForGroup(next._id),
    loadPointAwardsForGroup(next._id),
  ]);

  res.json({
    message: `You left ${previousName} and joined ${next.name}`,
    myGroup: summarizeGroup(next, updates, pointAwards),
  });
});

const assignGroupMember = asyncHandler(async (req, res) => {
  if (!isMonitorRole(req.user)) {
    throw httpError(403, "Only HR and admin can assign staff to a group");
  }

  await ensureGroupsSeeded();

  const groupId = String(req.params.groupId || "").trim();
  const userId = String(req.body.userId || "").trim();
  const makeTeamLead = Boolean(req.body.isTeamLead);

  if (!groupId || !userId) {
    throw httpError(400, "Group and staff member are required");
  }

  const group = await PaGroup.findById(groupId);
  if (!group) {
    throw httpError(404, "Group not found");
  }

  const staffMember = await User.findById(userId).select(
    "name department position role isActive"
  );
  if (!staffMember || !staffMember.isActive) {
    throw httpError(404, "Staff member not found or inactive");
  }

  const existing = await findGroupForUser(staffMember._id);
  if (existing) {
    throw httpError(
      400,
      `${staffMember.name} already belongs to ${existing.name}. Remove them first if they need to move.`
    );
  }

  await addUserToGroup(group, staffMember, { isTeamLead: makeTeamLead });

  const [updates, pointAwards] = await Promise.all([
    loadUpdatesForGroup(group._id),
    loadPointAwardsForGroup(group._id),
  ]);

  res.status(201).json({
    message: makeTeamLead
      ? `${staffMember.name} was assigned to ${group.name} as team lead`
      : `${staffMember.name} was assigned to ${group.name}`,
    group: summarizeGroup(group, updates, pointAwards),
  });
});

const setGroupTeamLead = asyncHandler(async (req, res) => {
  if (!isMonitorRole(req.user)) {
    throw httpError(403, "Only HR and admin can set a group team lead");
  }

  await ensureGroupsSeeded();

  const groupId = String(req.params.groupId || "").trim();
  const userId = String(req.params.userId || "").trim();
  const isTeamLead =
    req.body.isTeamLead === undefined ? true : Boolean(req.body.isTeamLead);

  if (!groupId || !userId) {
    throw httpError(400, "Group and staff member are required");
  }

  const group = await PaGroup.findById(groupId);
  if (!group) {
    throw httpError(404, "Group not found");
  }

  const member = group.members.find(
    (entry) => String(entry.user) === String(userId)
  );

  if (!member) {
    throw httpError(404, "That staff member is not in this group");
  }

  group.members.forEach((entry) => {
    entry.isTeamLead = false;
  });

  if (isTeamLead) {
    member.isTeamLead = true;
  }

  await group.save();

  const [updates, pointAwards] = await Promise.all([
    loadUpdatesForGroup(group._id),
    loadPointAwardsForGroup(group._id),
  ]);

  res.json({
    message: isTeamLead
      ? `${member.name} is now the team lead for ${group.name}`
      : `${member.name} is no longer the team lead for ${group.name}`,
    group: summarizeGroup(group, updates, pointAwards),
  });
});

const MAX_PROGRESS_AMOUNT = 1_000_000_000_000;

const parseProgressAmount = (value) => {
  const raw = String(value ?? "")
    .replace(/,/g, "")
    .trim();

  if (!/^\d+$/.test(raw)) {
    return null;
  }

  const amount = Number(raw);
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > MAX_PROGRESS_AMOUNT
  ) {
    return null;
  }

  return amount;
};

const createProgress = asyncHandler(async (req, res) => {
  const body = String(req.body.body || "").trim();
  const amount = parseProgressAmount(req.body.amount);

  if (!amount) {
    throw httpError(400, "Enter a progress figure greater than zero");
  }

  if (!body) {
    throw httpError(400, "Write a message before posting");
  }

  if (body.length > 2000) {
    throw httpError(400, "Progress update must be 2000 characters or fewer");
  }

  const group = await findGroupForUser(req.user._id);
  if (!group) {
    throw httpError(400, "Join a Project ADVANCE group before posting progress");
  }

  const salesByUserId = String(
    req.body.salesByUserId || req.user._id || ""
  ).trim();
  const creditedMember = group.members.find(
    (member) => String(member.user) === salesByUserId
  );

  if (!creditedMember) {
    throw httpError(400, "Select a group member who made this progress");
  }

  const payload = {
    group: group._id,
    author: req.user._id,
    authorName: req.user.name,
    salesBy: creditedMember.user,
    salesByName: creditedMember.name,
    body,
    amount,
    receiptStatus: "none",
  };

  if (req.file) {
    if (!hasCloudinaryConfig) {
      throw httpError(
        503,
        "Receipt upload is temporarily unavailable. Post progress without a receipt, or try again later."
      );
    }

    try {
      const upload = await uploadBuffer(req.file.buffer, {
        folder: "akb/pa-receipts",
        public_id: `pa_receipt_${group.key}_${req.user._id}_${Date.now()}`,
      });

      payload.receiptUrl = upload.secure_url || upload.url;
      payload.receiptPublicId = upload.public_id;
      payload.receiptStatus = "pending";
    } catch (uploadError) {
      throw httpError(
        uploadError.statusCode || 502,
        uploadError.message || "Could not upload receipt image"
      );
    }
  }

  const progress = await PaProgress.create(payload);

  if (payload.receiptStatus === "pending" && payload.receiptUrl) {
    await notifyReceiptPosted({
      authorName: creditedMember.name,
      groupName: group.name,
      body,
      amount,
      receiptUrl: payload.receiptUrl,
      postedByName:
        String(creditedMember.user) === String(req.user._id)
          ? ""
          : req.user.name,
    });
  }

  res.status(201).json({
    message: payload.receiptStatus === "pending"
      ? "Progress posted with receipt. An account officer must confirm it before HR can award points."
      : "Progress update posted.",
    update: serializeProgress(progress),
  });
});

const deleteProgress = asyncHandler(async (req, res) => {
  const updateId = String(req.params.updateId || "").trim();

  if (!updateId) {
    throw httpError(400, "Progress update is required");
  }

  const progress = await PaProgress.findById(updateId);
  if (!progress) {
    throw httpError(404, "Progress update not found");
  }

  const group = await PaGroup.findById(progress.group);
  if (!group) {
    throw httpError(404, "Group not found");
  }

  const userId = String(req.user._id);
  const isAuthor = String(progress.author) === userId;
  const isSalesMember = String(progress.salesBy || progress.author) === userId;
  const isTeamLead = group.members.some(
    (member) =>
      Boolean(member.isTeamLead) && String(member.user) === userId
  );
  const isGroupMember = group.members.some(
    (member) => String(member.user) === userId
  );
  const awaitingAccountOfficer =
    progress.receiptStatus === "pending" && Boolean(progress.receiptUrl);

  if (
    !isAuthor &&
    !isSalesMember &&
    !isMonitorRole(req.user) &&
    !isTeamLead &&
    !(awaitingAccountOfficer && isGroupMember)
  ) {
    throw httpError(403, "You can only delete your own progress updates");
  }

  const lockedForAuthor =
    ["accountApproved", "approved"].includes(progress.receiptStatus) ||
    Number(progress.pointsAwarded) > 0;

  if (
    (isAuthor || isSalesMember) &&
    !isMonitorRole(req.user) &&
    !isTeamLead &&
    lockedForAuthor
  ) {
    throw httpError(
      400,
      "This progress can no longer be deleted after the account officer has confirmed the receipt"
    );
  }

  const awards = await PaPointAward.find({ progress: progress._id });

  if (!awards.length && progress.pointAward) {
    const linked = await PaPointAward.findById(progress.pointAward);
    if (linked) {
      awards.push(linked);
    }
  }

  const removedPoints = awards.reduce(
    (sum, award) => sum + (Number(award.points) || 0),
    0
  );

  if (group && removedPoints) {
    group.totalPoints = Math.max(0, (group.totalPoints || 0) - removedPoints);
    await group.save();
  }

  if (awards.length) {
    await PaPointAward.deleteMany({
      _id: { $in: awards.map((award) => award._id) },
    });
  }

  if (progress.receiptPublicId) {
    try {
      await deleteAsset(progress.receiptPublicId);
    } catch (error) {
      console.error("Project ADVANCE receipt delete failed:", error.message);
    }
  }

  await progress.deleteOne();

  res.json({
    message: removedPoints
      ? `Progress update deleted. ${removedPoints} points were removed from ${group?.name || "the group"}.`
      : "Progress update deleted.",
  });
});

const reviewProgressReceipt = asyncHandler(async (req, res) => {
  if (!isAccountOfficer(req.user)) {
    throw httpError(403, "Only an account officer can confirm payment receipts");
  }

  await ensureGroupsSeeded();

  const updateId = String(req.params.updateId || "").trim();
  const action = String(req.body.action || "").trim().toLowerCase();
  const note = String(req.body.note || "").trim();

  if (!updateId) {
    throw httpError(400, "Progress update is required");
  }

  if (!["approve", "reject"].includes(action)) {
    throw httpError(400, "Choose approve or reject");
  }

  if (note.length > 500) {
    throw httpError(400, "Review note must be 500 characters or fewer");
  }

  const progress = await PaProgress.findById(updateId);
  if (!progress) {
    throw httpError(404, "Progress update not found");
  }

  if (progress.receiptStatus !== "pending" || !progress.receiptUrl) {
    throw httpError(400, "This update does not have a receipt waiting for account officer review");
  }

  const group = await PaGroup.findById(progress.group);
  if (!group) {
    throw httpError(404, "Group not found");
  }

  progress.receiptStatus = action === "reject" ? "rejected" : "accountApproved";
  progress.accountReviewedBy = req.user._id;
  progress.accountReviewedByName = req.user.name;
  progress.accountReviewedAt = new Date();
  progress.accountReviewNote = note;
  await progress.save();

  if (action === "approve") {
    await notifyReceiptApproved({
      authorName: progressSalesName(progress),
      groupName: group.name,
      officerName: req.user.name,
      note,
    });
  }

  res.json({
    message:
      action === "reject"
        ? `Receipt from ${progressSalesName(progress)} in ${group.name} was rejected`
        : `Receipt from ${progressSalesName(progress)} in ${group.name} was confirmed. HR can now award points.`,
    update: serializeProgress(progress),
  });
});

const awardReceiptPoints = asyncHandler(async (req, res) => {
  if (!isMonitorRole(req.user)) {
    throw httpError(403, "Only HR and admin can award points on a confirmed receipt");
  }

  await ensureGroupsSeeded();

  const updateId = String(req.params.updateId || "").trim();
  const note = String(req.body.note || "").trim();
  const points = Number(req.body.points);

  if (!updateId) {
    throw httpError(400, "Progress update is required");
  }

  if (note.length > 500) {
    throw httpError(400, "Note must be 500 characters or fewer");
  }

  if (!Number.isFinite(points) || !Number.isInteger(points) || points <= 0) {
    throw httpError(400, "Enter a whole number of points greater than zero");
  }

  if (points > 100000) {
    throw httpError(400, "Points amount is too large");
  }

  const progress = await PaProgress.findById(updateId);
  if (!progress || !progress.receiptUrl) {
    throw httpError(404, "Progress update not found");
  }

  if (progress.receiptStatus !== "accountApproved") {
    throw httpError(
      400,
      "Points can only be awarded after an account officer confirms the receipt"
    );
  }

  if (progress.pointsAwarded > 0 || progress.pointAward) {
    throw httpError(400, "Points were already awarded for this receipt");
  }

  const group = await PaGroup.findById(progress.group);
  if (!group) {
    throw httpError(404, "Group not found");
  }

  const award = await PaPointAward.create({
    group: group._id,
    points,
    note:
      note ||
      `Confirmed receipt from ${progressSalesName(progress)}: ${progress.body.slice(0, 120)}`,
    awardedBy: req.user._id,
    awardedByName: req.user.name,
    progress: progress._id,
  });

  group.totalPoints = (group.totalPoints || 0) + points;
  await group.save();

  progress.receiptStatus = "approved";
  progress.reviewedBy = req.user._id;
  progress.reviewedByName = req.user.name;
  progress.reviewedAt = new Date();
  progress.reviewNote = note;
  progress.pointsAwarded = points;
  progress.pointAward = award._id;
  await progress.save();

  res.json({
    message: `Awarded ${points} points to ${group.name} for the confirmed receipt from ${progressSalesName(progress)}`,
    update: serializeProgress(progress),
    award: serializePointAward(award),
    group: {
      _id: group._id,
      key: group.key,
      name: group.name,
      totalPoints: group.totalPoints,
      headcount: group.members.length,
    },
  });
});

const getReceiptDesk = asyncHandler(async (req, res) => {
  if (!isAccountOfficer(req.user)) {
    throw httpError(403, "Only an account officer can review payment receipts");
  }

  await ensureGroupsSeeded();

  const groups = await PaGroup.find().sort({ key: 1 });
  const updates = await PaProgress.find({
    group: { $in: groups.map((group) => group._id) },
    receiptUrl: { $nin: [null, ""] },
  })
    .populate("group", "name key")
    .sort({ createdAt: -1 });

  res.json({
    groups: groups.map((group) => {
      const receipts = updates
        .filter(
          (item) => String(item.group?._id || item.group) === String(group._id)
        )
        .map(serializeProgress);

      return {
        _id: group._id,
        key: group.key,
        name: group.name,
        headcount: group.members.length,
        totalPoints: group.totalPoints || 0,
        pendingCount: receipts.filter((item) => item.receiptStatus === "pending")
          .length,
        receipts,
      };
    }),
  });
});

const removeGroupMember = asyncHandler(async (req, res) => {
  if (!isAdminUser(req.user)) {
    throw httpError(403, "Only an administrator can remove staff from a group");
  }

  await ensureGroupsSeeded();

  const groupId = String(req.params.groupId || "").trim();
  const userId = String(req.params.userId || "").trim();

  if (!groupId || !userId) {
    throw httpError(400, "Group and staff member are required");
  }

  const group = await PaGroup.findById(groupId);
  if (!group) {
    throw httpError(404, "Group not found");
  }

  const member = group.members.find(
    (entry) => String(entry.user) === String(userId)
  );

  if (!member) {
    throw httpError(404, "That staff member is not in this group");
  }

  const memberName = member.name;
  group.members = group.members.filter(
    (entry) => String(entry.user) !== String(userId)
  );
  await group.save();

  res.json({
    message: `${memberName} was removed from ${group.name}. They can join another group.`,
    group: {
      _id: group._id,
      key: group.key,
      name: group.name,
      headcount: group.members.length,
      totalPoints: group.totalPoints || 0,
      members: group.members.map(serializeMember),
    },
  });
});

const getMonitor = asyncHandler(async (req, res) => {
  if (!isMonitorRole(req.user)) {
    throw httpError(403, "Only HR and admin can monitor Project ADVANCE groups");
  }

  await ensureGroupsSeeded();

  const groups = await PaGroup.find().sort({ key: 1 });
  const groupIds = groups.map((group) => group._id);

  const selectedId = req.query.groupId ? String(req.query.groupId) : "";
  const selectedGroup =
    groups.find((group) => String(group._id) === selectedId) || groups[0] || null;

  const [progressStats, assignableStaff, selectedUpdates, selectedAwards] =
    await Promise.all([
      loadProgressStatsForGroups(groupIds),
      loadAssignableStaff(groups),
      selectedGroup ? loadUpdatesForGroup(selectedGroup._id) : Promise.resolve([]),
      selectedGroup
        ? loadPointAwardsForGroup(selectedGroup._id)
        : Promise.resolve([]),
    ]);

  res.json({
    maxMembers: MAX_MEMBERS_PER_GROUP,
    assignableStaff,
    groups: groups.map((group) => {
      const stats = progressStats.get(String(group._id));
      const teamLead = group.members.find((member) => member.isTeamLead);

      return {
        _id: group._id,
        key: group.key,
        name: group.name,
        headcount: group.members.length,
        totalPoints: group.totalPoints || 0,
        updateCount: stats?.updateCount || 0,
        recordedTotal: stats?.recordedTotal || 0,
        pendingReceiptCount: stats?.pendingReceiptCount || 0,
        awaitingPointsCount: stats?.awaitingPointsCount || 0,
        latestUpdateAt: stats?.latestUpdateAt || null,
        teamLeadName: teamLead?.name || null,
      };
    }),
    selectedGroup: selectedGroup
      ? summarizeGroup(selectedGroup, selectedUpdates, selectedAwards)
      : null,
  });
});

module.exports = {
  assignGroupMember,
  awardReceiptPoints,
  createProgress,
  deleteProgress,
  getMonitor,
  getMyWorkspace,
  getReceiptDesk,
  joinGroup,
  leaveGroup,
  removeGroupMember,
  switchGroup,
  reviewProgressReceipt,
  setGroupTeamLead,
};

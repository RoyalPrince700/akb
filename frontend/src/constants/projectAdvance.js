export const MAX_MEMBERS_PER_GROUP = 6;

export const formatJoinedDate = (value) => {
  if (!value) {
    return "";
  }

  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

export const formatRecordedFigure = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return "0";
  }

  return Math.trunc(amount).toLocaleString("en-NG");
};

export const sumRecordedFigures = (updates) =>
  (updates || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

export const progressSalesMemberId = (item) => {
  const salesBy = item?.salesBy;
  if (salesBy) {
    if (typeof salesBy === "object") {
      return salesBy._id || salesBy.id || "";
    }
    return salesBy;
  }

  return progressAuthorId(item);
};

export const progressSalesMemberName = (item) =>
  item?.salesByName || item?.authorName || "Unknown";

export const progressWasUploadedBySomeoneElse = (item) =>
  String(progressSalesMemberId(item)) !== String(progressAuthorId(item));

export const progressAuthorId = (item) => {
  const author = item?.author;
  if (!author) {
    return "";
  }
  if (typeof author === "object") {
    return author._id || author.id || "";
  }
  return author;
};

export const currentUserId = (user) => user?.id ?? user?._id ?? "";

export const userIsGroupTeamLead = (user, members = []) => {
  const userId = String(currentUserId(user));
  if (!userId) {
    return false;
  }

  return (members || []).some(
    (member) =>
      Boolean(member?.isTeamLead) &&
      String(member?.user?._id || member?.user || member?._id) === userId
  );
};

export const userIsGroupMember = (user, members = []) => {
  const userId = String(currentUserId(user));
  if (!userId) {
    return false;
  }

  return (members || []).some(
    (member) => String(member?.user?._id || member?.user || member?._id) === userId
  );
};

export const canDeleteProgressUpdate = (user, item, { members = [] } = {}) => {
  if (!user) {
    return false;
  }

  if (user?.role === "hr" || user?.role === "admin") {
    return true;
  }

  if (userIsGroupTeamLead(user, members)) {
    return true;
  }

  if (isAwaitingAccountOfficer(item) && userIsGroupMember(user, members)) {
    return true;
  }

  const userId = String(currentUserId(user));
  const isAuthor = String(progressAuthorId(item)) === userId;
  const isSalesMember = String(progressSalesMemberId(item)) === userId;

  if (!isAuthor && !isSalesMember) {
    return false;
  }

  const lockedForAuthor =
    item?.receiptStatus === "accountApproved" ||
    item?.receiptStatus === "approved" ||
    Number(item?.pointsAwarded) > 0;

  return !lockedForAuthor;
};

export const isAwaitingAccountOfficer = (item) =>
  item?.receiptStatus === "pending" && Boolean(item?.receiptUrl);

export const formatFigureInput = (value) => {
  const digits = String(value || "")
    .replace(/\D/g, "")
    .replace(/^0+/, "")
    .slice(0, 15);

  if (!digits) {
    return "";
  }

  return Number(digits).toLocaleString("en-NG");
};

export const parseRecordedFigure = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) {
    return null;
  }

  const amount = Number(digits);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return null;
  }

  return amount;
};

export const formatProgressTime = (value) => {
  if (!value) {
    return "";
  }

  return new Date(value).toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

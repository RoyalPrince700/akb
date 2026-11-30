const escapeHtml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const buildSurveyEmailTemplate = ({
  customerName,
  csrName,
  message,
  surveyUrl,
}) => {
  const subject = "Accessible Publishers Customer Survey";
  const greetingName = customerName || "Customer";
  const intro =
    message ||
    "Thank you for speaking with Accessible Publishers Ltd. Kindly complete this short survey about your recent support experience.";
  const senderLine = csrName
    ? `This survey was triggered by ${csrName} after your CRM ticket was submitted.`
    : "This survey was triggered after your CRM ticket was submitted.";

  const text = [
    `Hello ${greetingName},`,
    "",
    intro,
    "",
    senderLine,
    "",
    `Survey link: ${surveyUrl}`,
    "",
    "Thank you,",
    "Accessible Publishers Ltd",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
      <p>Hello ${escapeHtml(greetingName)},</p>
      <p>${escapeHtml(intro)}</p>
      <p>${escapeHtml(senderLine)}</p>
      <p>
        <a href="${escapeHtml(surveyUrl)}" style="display: inline-block; background: #047857; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">
          Complete customer survey
        </a>
      </p>
      <p>If the button does not work, copy and paste this link into your browser:</p>
      <p><a href="${escapeHtml(surveyUrl)}">${escapeHtml(surveyUrl)}</a></p>
      <p>Thank you,<br />Accessible Publishers Ltd</p>
    </div>
  `;

  return {
    html,
    subject,
    text,
  };
};

const buildPasswordResetEmailTemplate = ({ name, resetUrl }) => {
  const greetingName = name || "there";
  const subject = "Reset your AKH password";
  const text = [
    `Hello ${greetingName},`,
    "",
    "We received a request to reset the password for your Accessible Knowledge Base account.",
    "",
    "Use this link to choose a new password. It expires in 1 hour:",
    resetUrl,
    "",
    "If you did not request this, you can ignore this email. Your password will stay the same.",
    "",
    "Thank you,",
    "Accessible Publishers Ltd",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
      <p>Hello ${escapeHtml(greetingName)},</p>
      <p>We received a request to reset the password for your Accessible Knowledge Base account.</p>
      <p>
        <a href="${escapeHtml(resetUrl)}" style="display: inline-block; background: #1d4ed8; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">
          Reset password
        </a>
      </p>
      <p>This link expires in 1 hour. If the button does not work, copy and paste this link into your browser:</p>
      <p><a href="${escapeHtml(resetUrl)}">${escapeHtml(resetUrl)}</a></p>
      <p>If you did not request this, you can ignore this email. Your password will stay the same.</p>
      <p>Thank you,<br />Accessible Publishers Ltd</p>
    </div>
  `;

  return {
    html,
    subject,
    text,
  };
};

const buildReceiptPostedEmailTemplate = ({
  officerName,
  authorName,
  groupName,
  body,
  amount,
  receiptUrl,
  postedByName = "",
  reviewUrl,
}) => {
  const greetingName = officerName || "Account Officer";
  const subject = `Project ADVANCE receipt from ${authorName} in ${groupName}`;
  const excerpt = String(body || "").trim();
  const figure = Number(amount) > 0 ? Number(amount).toLocaleString("en-NG") : "";
  const uploadedBy = String(postedByName || "").trim();
  const text = [
    `Hello ${greetingName},`,
    "",
    uploadedBy
      ? `${uploadedBy} uploaded a receipt in ${groupName} for progress by ${authorName}.`
      : `${authorName} posted a progress update in ${groupName} with a payment receipt attached.`,
    "",
    figure ? `Figure: ${figure}` : null,
    figure ? "" : null,
    excerpt ? `Update: ${excerpt}` : null,
    excerpt ? "" : null,
    receiptUrl ? `Receipt image: ${receiptUrl}` : null,
    receiptUrl ? "" : null,
    "Please review and confirm or reject the receipt.",
    reviewUrl ? `Open the receipt desk: ${reviewUrl}` : null,
    "",
    "Thank you,",
    "Accessible Publishers Ltd",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
      <p>Hello ${escapeHtml(greetingName)},</p>
      ${
        uploadedBy
          ? `<p><strong>${escapeHtml(uploadedBy)}</strong> uploaded a receipt in <strong>${escapeHtml(groupName)}</strong> for progress by <strong>${escapeHtml(authorName)}</strong>.</p>`
          : `<p><strong>${escapeHtml(authorName)}</strong> posted a progress update in <strong>${escapeHtml(groupName)}</strong> with a payment receipt attached.</p>`
      }
      ${figure ? `<p>Figure: <strong>${escapeHtml(figure)}</strong></p>` : ""}
      ${excerpt ? `<p>Update: ${escapeHtml(excerpt)}</p>` : ""}
      ${
        receiptUrl
          ? `<p><a href="${escapeHtml(receiptUrl)}"><img src="${escapeHtml(receiptUrl)}" alt="Payment receipt" style="max-width: 420px; border-radius: 8px; border: 1px solid #e2e8f0;" /></a></p>`
          : ""
      }
      <p>Please review and confirm or reject the receipt.</p>
      ${
        reviewUrl
          ? `<p><a href="${escapeHtml(reviewUrl)}" style="display: inline-block; background: #0369a1; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">Open receipt desk</a></p>`
          : ""
      }
      <p>Thank you,<br />Accessible Publishers Ltd</p>
    </div>
  `;

  return { html, subject, text };
};

const buildReceiptApprovedEmailTemplate = ({
  hrName,
  authorName,
  groupName,
  officerName,
  note,
  reviewUrl,
}) => {
  const greetingName = hrName || "HR";
  const subject = `Account officer confirmed a Project ADVANCE receipt in ${groupName}`;
  const noteLine = String(note || "").trim();
  const text = [
    `Hello ${greetingName},`,
    "",
    `${officerName} confirmed the payment receipt from ${authorName} in ${groupName}.`,
    "",
    "HR can now award points for this update.",
    noteLine ? "" : null,
    noteLine ? `Account officer note: ${noteLine}` : null,
    reviewUrl ? `Open Project ADVANCE: ${reviewUrl}` : null,
    "",
    "Thank you,",
    "Accessible Publishers Ltd",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
      <p>Hello ${escapeHtml(greetingName)},</p>
      <p><strong>${escapeHtml(officerName)}</strong> confirmed the payment receipt from <strong>${escapeHtml(authorName)}</strong> in <strong>${escapeHtml(groupName)}</strong>.</p>
      <p>HR can now award points for this update.</p>
      ${noteLine ? `<p>Account officer note: ${escapeHtml(noteLine)}</p>` : ""}
      ${
        reviewUrl
          ? `<p><a href="${escapeHtml(reviewUrl)}" style="display: inline-block; background: #047857; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">Open Project ADVANCE</a></p>`
          : ""
      }
      <p>Thank you,<br />Accessible Publishers Ltd</p>
    </div>
  `;

  return { html, subject, text };
};

const taskDetailLines = ({ title, priorityLabel, dueDateLabel, description }) => {
  const excerpt = String(description || "").trim();
  const lines = [
    `Task: ${title}`,
    priorityLabel ? `Priority: ${priorityLabel}` : null,
    dueDateLabel ? `Due: ${dueDateLabel}` : null,
    excerpt ? "" : null,
    excerpt ? excerpt : null,
  ].filter((line) => line !== null);

  return lines;
};

const taskDetailHtml = ({ title, priorityLabel, dueDateLabel, description }) => {
  const excerpt = String(description || "").trim();

  return `
    <p><strong>Task:</strong> ${escapeHtml(title)}</p>
    ${priorityLabel ? `<p><strong>Priority:</strong> ${escapeHtml(priorityLabel)}</p>` : ""}
    ${dueDateLabel ? `<p><strong>Due:</strong> ${escapeHtml(dueDateLabel)}</p>` : ""}
    ${excerpt ? `<p>${escapeHtml(excerpt)}</p>` : ""}
  `;
};

const buildTaskAssignedEmailTemplate = ({
  recipientName,
  actorName,
  title,
  description,
  priorityLabel,
  dueDateLabel,
  taskUrl,
}) => {
  const greetingName = recipientName || "there";
  const assigner = actorName || "A teammate";
  const subject = `You've been assigned: ${title}`;
  const text = [
    `Hello ${greetingName},`,
    "",
    `${assigner} assigned you to a task on the taskboard.`,
    "",
    ...taskDetailLines({ title, priorityLabel, dueDateLabel, description }),
    "",
    taskUrl ? `Open the task: ${taskUrl}` : null,
    "",
    "Thank you,",
    "Accessible Publishers Ltd",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
      <p>Hello ${escapeHtml(greetingName)},</p>
      <p><strong>${escapeHtml(assigner)}</strong> assigned you to a task on the taskboard.</p>
      ${taskDetailHtml({ title, priorityLabel, dueDateLabel, description })}
      ${
        taskUrl
          ? `<p><a href="${escapeHtml(taskUrl)}" style="display: inline-block; background: #1d4ed8; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">Open task</a></p>`
          : ""
      }
      <p>Thank you,<br />Accessible Publishers Ltd</p>
    </div>
  `;

  return { html, subject, text };
};

const buildTaskDoneEmailTemplate = ({
  recipientName,
  actorName,
  title,
  description,
  priorityLabel,
  dueDateLabel,
  taskUrl,
}) => {
  const greetingName = recipientName || "there";
  const actor = actorName || "A teammate";
  const subject = `Task completed: ${title}`;
  const text = [
    `Hello ${greetingName},`,
    "",
    `${actor} marked "${title}" as done on the taskboard.`,
    "",
    ...taskDetailLines({ title, priorityLabel, dueDateLabel, description }),
    "",
    taskUrl ? `Open the task: ${taskUrl}` : null,
    "",
    "Thank you,",
    "Accessible Publishers Ltd",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
      <p>Hello ${escapeHtml(greetingName)},</p>
      <p><strong>${escapeHtml(actor)}</strong> marked <strong>${escapeHtml(title)}</strong> as done on the taskboard.</p>
      ${taskDetailHtml({ title, priorityLabel, dueDateLabel, description })}
      ${
        taskUrl
          ? `<p><a href="${escapeHtml(taskUrl)}" style="display: inline-block; background: #047857; color: #ffffff; padding: 12px 18px; border-radius: 999px; text-decoration: none; font-weight: 700;">Open task</a></p>`
          : ""
      }
      <p>Thank you,<br />Accessible Publishers Ltd</p>
    </div>
  `;

  return { html, subject, text };
};

module.exports = {
  buildPasswordResetEmailTemplate,
  buildReceiptApprovedEmailTemplate,
  buildReceiptPostedEmailTemplate,
  buildSurveyEmailTemplate,
  buildTaskAssignedEmailTemplate,
  buildTaskDoneEmailTemplate,
};

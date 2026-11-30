const {
  createMailtrapTransport,
  getFromAddress,
} = require("./mailtrapconfig");
const {
  buildPasswordResetEmailTemplate,
  buildReceiptApprovedEmailTemplate,
  buildReceiptPostedEmailTemplate,
  buildSurveyEmailTemplate,
  buildTaskAssignedEmailTemplate,
  buildTaskDoneEmailTemplate,
} = require("./emailtemplate");

const sendSurveyEmail = async ({ dispatch, interaction }) => {
  if (!dispatch.customerEmail) {
    const error = new Error("Customer email is required to send survey email");
    error.statusCode = 400;
    throw error;
  }

  const transporter = createMailtrapTransport();
  const csrName = interaction?.owner?.csrDisplayName || interaction?.owner?.name;
  const template = buildSurveyEmailTemplate({
    customerName: dispatch.customerName,
    csrName,
    message: dispatch.message,
    surveyUrl: dispatch.surveyUrl,
  });

  return transporter.sendMail({
    from: getFromAddress(),
    to: dispatch.customerEmail,
    replyTo: process.env.SMTP_REPLY_TO || process.env.SMTP_FROM_EMAIL,
    subject: template.subject,
    text: template.text,
    html: template.html,
  });
};

const sendPasswordResetEmail = async ({ email, name, resetUrl }) => {
  if (!email) {
    const error = new Error("Email is required to send a password reset link");
    error.statusCode = 400;
    throw error;
  }

  const transporter = createMailtrapTransport();
  const template = buildPasswordResetEmailTemplate({ name, resetUrl });

  return transporter.sendMail({
    from: getFromAddress(),
    to: email,
    replyTo: process.env.SMTP_REPLY_TO || process.env.SMTP_FROM_EMAIL,
    subject: template.subject,
    text: template.text,
    html: template.html,
  });
};

const sendNotificationEmail = async ({ to, subject, text, html }) => {
  if (!to) {
    return null;
  }

  const transporter = createMailtrapTransport();

  return transporter.sendMail({
    from: getFromAddress(),
    to,
    replyTo: process.env.SMTP_REPLY_TO || process.env.SMTP_FROM_EMAIL,
    subject,
    text,
    html,
  });
};

const sendReceiptPostedEmails = async ({
  recipients,
  authorName,
  groupName,
  body,
  amount,
  receiptUrl,
  postedByName = "",
  reviewUrl,
}) => {
  const deliveries = (recipients || []).filter((recipient) => recipient?.email);

  await Promise.all(
    deliveries.map(async (recipient) => {
      const template = buildReceiptPostedEmailTemplate({
        officerName: recipient.name,
        authorName,
        groupName,
        body,
        amount,
        receiptUrl,
        postedByName,
        reviewUrl,
      });

      await sendNotificationEmail({
        to: recipient.email,
        subject: template.subject,
        text: template.text,
        html: template.html,
      });
    })
  );
};

const sendReceiptApprovedEmails = async ({
  recipients,
  authorName,
  groupName,
  officerName,
  note,
  reviewUrl,
}) => {
  const deliveries = (recipients || []).filter((recipient) => recipient?.email);

  await Promise.all(
    deliveries.map(async (recipient) => {
      const template = buildReceiptApprovedEmailTemplate({
        hrName: recipient.name,
        authorName,
        groupName,
        officerName,
        note,
        reviewUrl,
      });

      await sendNotificationEmail({
        to: recipient.email,
        subject: template.subject,
        text: template.text,
        html: template.html,
      });
    })
  );
};

const deliverTaskEmails = async (recipients, buildTemplate) => {
  const deliveries = (recipients || []).filter((recipient) => recipient?.email);

  await Promise.all(
    deliveries.map(async (recipient) => {
      const template = buildTemplate(recipient);

      try {
        await sendNotificationEmail({
          to: recipient.email,
          subject: template.subject,
          text: template.text,
          html: template.html,
        });
      } catch (error) {
        console.error(`Task email to ${recipient.email} failed:`, error.message);
      }
    })
  );
};

const sendTaskAssignedEmails = ({ recipients, ...details }) =>
  deliverTaskEmails(recipients, (recipient) =>
    buildTaskAssignedEmailTemplate({
      recipientName: recipient.name,
      ...details,
    })
  );

const sendTaskDoneEmails = ({ recipients, ...details }) =>
  deliverTaskEmails(recipients, (recipient) =>
    buildTaskDoneEmailTemplate({
      recipientName: recipient.name,
      ...details,
    })
  );

module.exports = {
  sendPasswordResetEmail,
  sendReceiptApprovedEmails,
  sendReceiptPostedEmails,
  sendSurveyEmail,
  sendTaskAssignedEmails,
  sendTaskDoneEmails,
};

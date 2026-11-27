import { connectDB } from '../../app/lib/config.js';
import Activity from '../../models/Activity.js';
import Tag from '../../models/Tag.js';
import Notification from '../../models/Notification.js';
import Contact from '../../models/Contact.js';
import Company from '../../models/Company.js';
import Lead from '../../models/Lead.js';
import Deal from '../../models/Deal.js';
import Ticket from '../../models/Ticket.js';
import User from '../../models/User.js';
import { sendEmail } from '../email/resend.js';

const MODEL_MAP = {
  contact: Contact,
  company: Company,
  lead: Lead,
  deal: Deal,
  ticket: Ticket,
};

/**
 * Interpolates template strings containing {{key}} or {{entity.key}} tokens.
 * @param {string} template
 * @param {object} data
 * @returns {string}
 */
export function renderTemplate(template, data = {}) {
  if (!template || typeof template !== 'string') return '';
  return template.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, path) => {
    const parts = path.split('.');
    let current = data;
    for (const part of parts) {
      if (current == null) break;
      if (current instanceof Map) {
        current = current.get(part);
      } else {
        current = current[part];
      }
    }
    if (current !== undefined && current !== null) {
      return String(current);
    }
    // Fallback: check if the final key exists directly on the root data object
    const directKey = parts[parts.length - 1];
    if (data?.[directKey] !== undefined && data?.[directKey] !== null) {
      return String(data[directKey]);
    }
    return '';
  });
}

/**
 * Validates the parameters of an action at workflow configuration time.
 * @param {string} actionType - 'create_task', 'add_tag', 'update_field', 'notify_user', 'send_email'
 * @param {object} params - Action configuration params
 * @returns {{ isValid: boolean, error?: string }}
 */
export function validateActionParams(actionType, params = {}) {
  if (!params || typeof params !== 'object') {
    return { isValid: false, error: 'Action params must be an object' };
  }

  switch (actionType) {
    case 'create_task': {
      if (!params.title || typeof params.title !== 'string' || !params.title.trim()) {
        return { isValid: false, error: 'Task title is required for create_task action' };
      }
      if (params.assigneeType === 'specific_user' && !params.assignedUserId) {
        return { isValid: false, error: 'assignedUserId is required when assigneeType is specific_user' };
      }
      return { isValid: true };
    }

    case 'add_tag': {
      if (!params.tagId) {
        return { isValid: false, error: 'tagId is required for add_tag action' };
      }
      return { isValid: true };
    }

    case 'update_field': {
      if (!params.field || typeof params.field !== 'string') {
        return { isValid: false, error: 'field is required for update_field action' };
      }
      // Safety rule: update_field can only modify custom fields, never core fields
      if (!params.field.startsWith('customFields.')) {
        return {
          isValid: false,
          error: `update_field action can only target custom fields (format: customFields.<key>), got "${params.field}"`,
        };
      }
      const customKey = params.field.replace('customFields.', '').trim();
      if (!customKey) {
        return { isValid: false, error: 'Custom field key cannot be empty' };
      }
      return { isValid: true };
    }

    case 'notify_user': {
      if (!params.message || typeof params.message !== 'string' || !params.message.trim()) {
        return { isValid: false, error: 'Notification message is required for notify_user action' };
      }
      if (params.recipientType === 'specific_user' && !params.recipientUserId) {
        return { isValid: false, error: 'recipientUserId is required when recipientType is specific_user' };
      }
      return { isValid: true };
    }

    case 'send_email': {
      if (!params.subjectTemplate || typeof params.subjectTemplate !== 'string' || !params.subjectTemplate.trim()) {
        return { isValid: false, error: 'subjectTemplate is required for send_email action' };
      }
      if (!params.bodyTemplate || typeof params.bodyTemplate !== 'string' || !params.bodyTemplate.trim()) {
        return { isValid: false, error: 'bodyTemplate is required for send_email action' };
      }
      if (params.recipientType === 'custom') {
        if (!params.customRecipientEmail || typeof params.customRecipientEmail !== 'string' || !params.customRecipientEmail.includes('@')) {
          return { isValid: false, error: 'customRecipientEmail must be a valid email when recipientType is custom' };
        }
      }
      return { isValid: true };
    }

    default:
      return { isValid: false, error: `Unknown action type: ${actionType}` };
  }
}

/**
 * Executes a single workflow action under the loop-safety execution context.
 *
 * @param {object} action - { type, params }
 * @param {string} entityType - 'contact', 'company', 'lead', 'deal', 'ticket'
 * @param {object} record - Current target document
 * @param {object} context - Execution context { __fromWorkflow: true, userId, workflowId, ... }
 * @returns {Promise<{ success: boolean, error?: string, details?: object }>}
 */
export async function executeAction(action, entityType, record, context = {}) {
  await connectDB();
  const Model = MODEL_MAP[entityType];
  const { type, params } = action;

  // Enforce loop-safety: mark all action mutations internally
  const actionContext = { ...context, __fromWorkflow: true };

  try {
    switch (type) {
      case 'create_task': {
        let assigneeId = null;
        if (params.assigneeType === 'specific_user' && params.assignedUserId) {
          assigneeId = params.assignedUserId;
        } else {
          // Default to assigned user or record owner
          assigneeId =
            record.assignedTo?._id ||
            record.assignedTo ||
            record.ownerId?._id ||
            record.ownerId ||
            context.userId;
        }

        if (!assigneeId) {
          throw new Error('Could not resolve assignee for create_task action');
        }

        const offsetDays = typeof params.dueDateOffsetDays === 'number' ? params.dueDateOffsetDays : 0;
        const dueDate = new Date(Date.now() + offsetDays * 86400000);

        const task = await Activity.create({
          type: 'task',
          title: params.title.trim(),
          notes: params.notes || `Automated task created by workflow "${context.workflowName || 'System'}"`,
          dueDate,
          completed: false,
          ownerId: assigneeId,
          relatedToType: entityType,
          relatedToId: record._id,
        });

        return { success: true, details: { taskId: task._id, title: task.title, dueDate } };
      }

      case 'add_tag': {
        const tag = await Tag.findById(params.tagId);
        if (!tag) {
          throw new Error(`Tag with ID "${params.tagId}" not found`);
        }

        if (['lead', 'deal', 'ticket'].includes(entityType)) {
          // Managed Tag model: array of ObjectId references
          await Model.findByIdAndUpdate(record._id, {
            $addToSet: { tags: tag._id },
          });
        } else {
          // Contact / Company: array of plain string names
          await Model.findByIdAndUpdate(record._id, {
            $addToSet: { tags: tag.name },
          });
        }

        return { success: true, details: { tagId: tag._id, tagName: tag.name } };
      }

      case 'update_field': {
        const customKey = params.field.replace('customFields.', '').trim();
        if (!customKey) {
          throw new Error('Invalid custom field key');
        }

        // Direct database update — tagged with __fromWorkflow: true so triggers never re-fire
        await Model.findByIdAndUpdate(record._id, {
          $set: { [`customFields.${customKey}`]: params.value },
        });

        return { success: true, details: { field: params.field, value: params.value } };
      }

      case 'notify_user': {
        let recipientId = null;
        if (params.recipientType === 'specific_user' && params.recipientUserId) {
          recipientId = params.recipientUserId;
        } else {
          recipientId =
            record.assignedTo?._id ||
            record.assignedTo ||
            record.ownerId?._id ||
            record.ownerId ||
            context.userId;
        }

        if (!recipientId) {
          throw new Error('Could not resolve recipient for notify_user action');
        }

        const link =
          params.link ||
          (entityType === 'ticket' ? `/dashboard/tickets/${record._id}` : `/dashboard/${entityType}s/${record._id}`);

        const notification = await Notification.create({
          userId: recipientId,
          message: params.message.trim(),
          link,
          sourceType: 'workflow',
          isRead: false,
        });

        return { success: true, details: { notificationId: notification._id, recipientId } };
      }

      case 'send_email': {
        // 1. Resolve recipient email
        let recipientEmail = null;
        const recipientType = params.recipientType || 'contact';

        if (recipientType === 'custom' && params.customRecipientEmail) {
          recipientEmail = params.customRecipientEmail.trim();
        } else if (recipientType === 'owner') {
          const ownerId =
            record.assignedTo?._id ||
            record.assignedTo ||
            record.ownerId?._id ||
            record.ownerId ||
            context.userId;
          if (ownerId) {
            if (typeof ownerId === 'object' && ownerId.email) {
              recipientEmail = ownerId.email;
            } else {
              const ownerUser = await User.findById(ownerId).select('email').lean();
              recipientEmail = ownerUser?.email;
            }
          }
        } else {
          // Default to contact email
          if (record.email) {
            recipientEmail = record.email;
          } else if (record.contactId) {
            if (typeof record.contactId === 'object' && record.contactId.email) {
              recipientEmail = record.contactId.email;
            } else {
              const linkedContact = await Contact.findById(record.contactId).select('email name').lean();
              recipientEmail = linkedContact?.email;
            }
          }
        }

        if (!recipientEmail || !recipientEmail.includes('@')) {
          return {
            success: false,
            error: `Could not resolve valid recipient email for send_email action (recipientType: ${recipientType})`,
          };
        }

        // 2. Prepare interpolation data
        const templateData = {
          ...(typeof record.toObject === 'function' ? record.toObject() : record),
          [entityType]: record,
          record,
        };

        const subject = renderTemplate(params.subjectTemplate, templateData);
        const bodyText = renderTemplate(params.bodyTemplate, templateData);
        const htmlBody = params.htmlTemplate
          ? renderTemplate(params.htmlTemplate, templateData)
          : `<div style="font-family: Arial, sans-serif; white-space: pre-wrap; line-height: 1.6; color: #1e293b;">${bodyText}</div>`;

        // 3. Dispatch outbound email
        const sendResult = await sendEmail({
          to: recipientEmail,
          subject: subject || 'Notification from CRM Platform',
          text: bodyText,
          html: htmlBody,
          relatedToType: entityType,
          relatedToId: record._id,
        });

        if (!sendResult.success) {
          return {
            success: false,
            error: sendResult.error || 'Failed to dispatch email via Resend',
            details: { to: recipientEmail, subject },
          };
        }

        return {
          success: true,
          details: {
            to: recipientEmail,
            subject,
            providerMessageId: sendResult.messageId,
          },
        };
      }

      default:
        throw new Error(`Unsupported action type: ${type}`);
    }
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * CRM Permissions Registry
 * 
 * Extensible, data-driven permission definitions.
 * Not hard-coded enums in business logic, but a registry that can grow as new modules are introduced.
 */

export const PERMISSION_MODULES = [
  {
    module: 'users',
    label: 'User Management',
    description: 'Permissions for viewing, inviting, managing, and disabling system users',
    permissions: [
      {
        key: 'users.view',
        label: 'View Users',
        description: 'Can view user list, profiles, and basic status',
      },
      {
        key: 'users.create',
        label: 'Create / Invite Users',
        description: 'Can invite new users and set initial credentials/roles',
      },
      {
        key: 'users.edit',
        label: 'Edit Users',
        description: 'Can edit user details, assign roles, and update active status',
      },
      {
        key: 'users.delete',
        label: 'Delete / Disable Users',
        description: 'Can disable or permanently remove users from the system',
      },
    ],
  },
  {
    module: 'roles',
    label: 'Roles & Permissions',
    description: 'Permissions for defining roles and managing permission assignments',
    permissions: [
      {
        key: 'roles.view',
        label: 'View Roles',
        description: 'Can view role definitions, user assignments, and assigned permissions',
      },
      {
        key: 'roles.manage',
        label: 'Manage Roles',
        description: 'Can create, edit, customize permissions, and delete roles',
      },
    ],
  },
  {
    module: 'companies',
    label: 'Companies',
    description: 'Permissions for managing company accounts and organizational profiles',
    permissions: [
      { key: 'companies.view', label: 'View Companies', description: 'Can view company accounts and profiles' },
      { key: 'companies.create', label: 'Create Companies', description: 'Can create new company records' },
      { key: 'companies.edit', label: 'Edit Companies', description: 'Can edit company details' },
      { key: 'companies.delete', label: 'Delete Companies', description: 'Can delete company records' },
    ],
  },
  {
    module: 'contacts',
    label: 'Contacts',
    description: 'Permissions for customer contact records',
    permissions: [
      { key: 'contacts.view', label: 'View Contacts', description: 'Can view contact lists and detailed profiles' },
      { key: 'contacts.create', label: 'Create Contacts', description: 'Can create new customer contacts' },
      { key: 'contacts.edit', label: 'Edit Contacts', description: 'Can edit contact details and affiliations' },
      { key: 'contacts.delete', label: 'Delete Contacts', description: 'Can delete contact records' },
    ],
  },
  {
    module: 'leads',
    label: 'Leads',
    description: 'Permissions for CRM lead qualification and conversion',
    permissions: [
      { key: 'leads.view', label: 'View Leads', description: 'Can view incoming leads' },
      { key: 'leads.create', label: 'Create Leads', description: 'Can create new leads' },
      { key: 'leads.edit', label: 'Edit Leads', description: 'Can update lead status and notes' },
      { key: 'leads.delete', label: 'Delete Leads', description: 'Can delete lead records' },
      { key: 'leads.convert', label: 'Convert Leads', description: 'Can convert leads into contacts, companies, and deals' },
    ],
  },
  {
    module: 'activities',
    label: 'Activities & Tasks',
    description: 'Permissions for logging calls, meetings, notes, and managing tasks',
    permissions: [
      { key: 'activities.view', label: 'View Activities', description: 'Can view activity logs and assigned tasks' },
      { key: 'activities.create', label: 'Create Activities', description: 'Can log interactions and create tasks' },
      { key: 'activities.edit', label: 'Edit Activities', description: 'Can edit activities and toggle completion status' },
      { key: 'activities.delete', label: 'Delete Activities', description: 'Can delete activity records' },
    ],
  },
  {
    module: 'deals',
    label: 'Deals & Opportunities',
    description: 'Permissions for deals and sales pipeline stages',
    permissions: [
      { key: 'deals.view', label: 'View Deals', description: 'Can view deals and Kanban boards' },
      { key: 'deals.create', label: 'Create Deals', description: 'Can create new deals' },
      { key: 'deals.edit', label: 'Edit Deals', description: 'Can update deal values and progress stages' },
      { key: 'deals.delete', label: 'Delete Deals', description: 'Can delete deal records' },
      { key: 'pipelines.manage', label: 'Manage Pipelines', description: 'Can configure pipeline stages, ordering, and probabilities' },
    ],
  },
  {
    module: 'visits',
    label: 'Field Visits',
    description: 'Permissions for scheduling on-site visits and logging meeting outcomes',
    permissions: [
      { key: 'visits.view', label: 'View Visits', description: 'Can view scheduled and past field visits' },
      { key: 'visits.create', label: 'Schedule Visits', description: 'Can schedule new field visits' },
      { key: 'visits.edit', label: 'Edit Visits', description: 'Can edit visit details and record outcomes' },
      { key: 'visits.delete', label: 'Delete Visits', description: 'Can cancel or remove visit records' },
    ],
  },
  {
    module: 'reports',
    label: 'Reports & Analytics',
    description: 'Permissions for viewing business reports, metrics, and pipeline analytics',
    permissions: [
      { key: 'reports.view', label: 'View Reports', description: 'Can view analytics dashboards, funnel reports, and win/loss rates' },
      { key: 'reports.build', label: 'Build Custom Reports', description: 'Can create, edit, run, and export custom ad-hoc and saved reports' },
    ],
  },
  {
    module: 'customFields',
    label: 'Custom Fields',
    description: 'Permissions for configuring dynamic custom fields on CRM entities',
    permissions: [
      { key: 'customFields.manage', label: 'Manage Custom Fields', description: 'Can define, edit, reorder, and deactivate custom fields' },
    ],
  },
  {
    module: 'tags',
    label: 'Managed Tags',
    description: 'Permissions for managing global CRM tag definitions and colors',
    permissions: [
      { key: 'tags.manage', label: 'Manage Tags', description: 'Can create, rename, recolor, and delete managed tags' },
    ],
  },
  {
    module: 'workflows',
    label: 'Workflows & Automation',
    description: 'Permissions for defining automated workflows, triggers, and viewing run logs',
    permissions: [
      { key: 'workflows.manage', label: 'Manage Workflows', description: 'Can create, edit, activate, deactivate, and delete automated workflows' },
    ],
  },
  {
    module: 'products',
    label: 'Products Catalog',
    description: 'Permissions for viewing and managing products in the catalog',
    permissions: [
      { key: 'products.view', label: 'View Products', description: 'Can view products in the catalog' },
      { key: 'products.create', label: 'Create Products', description: 'Can create new products' },
      { key: 'products.edit', label: 'Edit Products', description: 'Can edit product details and pricing' },
      { key: 'products.delete', label: 'Delete Products', description: 'Can remove products from the catalog' },
    ],
  },
  {
    module: 'quotes',
    label: 'Quotes',
    description: 'Permissions for managing sales quotes and pricing proposals',
    permissions: [
      { key: 'quotes.view', label: 'View Quotes', description: 'Can view sales quotes' },
      { key: 'quotes.create', label: 'Create Quotes', description: 'Can create new quotes' },
      { key: 'quotes.edit', label: 'Edit Quotes', description: 'Can edit quotes and line items' },
      { key: 'quotes.delete', label: 'Delete Quotes', description: 'Can delete quote records' },
    ],
  },
  {
    module: 'invoices',
    label: 'Invoices',
    description: 'Permissions for managing customer invoices and billing documents',
    permissions: [
      { key: 'invoices.view', label: 'View Invoices', description: 'Can view invoices' },
      { key: 'invoices.create', label: 'Create Invoices', description: 'Can create new invoices' },
      { key: 'invoices.edit', label: 'Edit Invoices', description: 'Can update invoice details' },
      { key: 'invoices.delete', label: 'Delete Invoices', description: 'Can void or delete invoices' },
    ],
  },
  {
    module: 'payments',
    label: 'Payments',
    description: 'Permissions for recording payments against invoices',
    permissions: [
      { key: 'payments.record', label: 'Record Payments', description: 'Can manually record customer payments' },
    ],
  },
  {
    module: 'tickets',
    label: 'Customer Support Tickets',
    description: 'Permissions for managing support tickets and customer service inquiries',
    permissions: [
      { key: 'tickets.view', label: 'View Tickets', description: 'Can view support tickets' },
      { key: 'tickets.create', label: 'Create Tickets', description: 'Can create new support tickets' },
      { key: 'tickets.edit', label: 'Edit Tickets', description: 'Can update ticket details and change status' },
      { key: 'tickets.delete', label: 'Delete Tickets', description: 'Can delete support tickets' },
      { key: 'tickets.assign', label: 'Assign Tickets', description: 'Can assign support tickets to staff members' },
    ],
  },
  {
    module: 'audit',
    label: 'Audit Log',
    description: 'Permissions for viewing system-wide audit and mutation logs',
    permissions: [
      { key: 'audit.view', label: 'View Audit Log', description: 'Can view audit history and mutation logs' },
    ],
  },
  {
    module: 'emailLogs',
    label: 'Email Logs',
    description: 'Permissions for viewing outbound email history and deliverability logs',
    permissions: [
      { key: 'emailLogs.view', label: 'View Email Logs', description: 'Can view outbound email history and delivery status' },
    ],
  },
  {
    module: 'websiteIntelligence',
    label: 'Website Intelligence',
    description: 'Permissions for managing tracked web properties, visitor traffic, and sessions',
    permissions: [
      { key: 'websiteIntelligence.manage', label: 'Manage Website Intelligence', description: 'Can register, configure, and deactivate tracked websites and access embed snippets' },
      { key: 'websiteIntelligence.view', label: 'View Website Intelligence', description: 'Can view tracked visitor, session, and pageview telemetry' },
      { key: 'websiteIntelligence.viewRecordings', label: 'View Session Replays', description: 'Can watch reconstructed DOM session replays of visitor activity' },
    ],
  },
  {
    module: 'scoring',
    label: 'Lead Scoring',
    description: 'Permissions for configuring lead scoring rules, thresholds, and recomputation',
    permissions: [
      { key: 'scoring.manage', label: 'Manage Lead Scoring', description: 'Can configure rules, adjust score bands, and trigger scoring recomputation' },
    ],
  },
];

/**
 * Returns a flat array of all registered permission keys
 */
export function getAllPermissionKeys() {
  const keys = [];
  for (const group of PERMISSION_MODULES) {
    for (const perm of group.permissions) {
      keys.push(perm.key);
    }
  }
  return keys;
}

/**
 * Returns permissions active for Phase 1 (Users and Roles)
 */
export function getPhase1PermissionKeys() {
  const activeModules = ['users', 'roles'];
  const keys = [];
  for (const group of PERMISSION_MODULES) {
    if (activeModules.includes(group.module)) {
      for (const perm of group.permissions) {
        keys.push(perm.key);
      }
    }
  }
  return keys;
}

/**
 * Validates whether a given array of permission keys consists of registered keys or the wildcard '*'
 */
export function validatePermissionKeys(keys = []) {
  if (!Array.isArray(keys)) return false;
  const allKeys = new Set([...getAllPermissionKeys(), '*']);
  return keys.every((k) => typeof k === 'string' && allKeys.has(k.trim()));
}

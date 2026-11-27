/**
 * Input validation utilities for API routes and forms
 * Uses strict plain JavaScript validation rules
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email) {
  if (!email || typeof email !== 'string') return 'Email is required';
  const trimmed = email.trim();
  if (!EMAIL_REGEX.test(trimmed)) return 'Invalid email address format';
  if (trimmed.length > 150) return 'Email cannot exceed 150 characters';
  return null;
}

export function validatePassword(password, minLength = 6) {
  if (!password || typeof password !== 'string') return 'Password is required';
  if (password.length < minLength) return `Password must be at least ${minLength} characters`;
  if (password.length > 128) return 'Password cannot exceed 128 characters';
  return null;
}

export function validateName(name) {
  if (!name || typeof name !== 'string') return 'Name is required';
  const trimmed = name.trim();
  if (trimmed.length < 2) return 'Name must be at least 2 characters';
  if (trimmed.length > 100) return 'Name cannot exceed 100 characters';
  return null;
}

export function validateSignupInput(body = {}) {
  const errors = {};
  const nameErr = validateName(body.name);
  if (nameErr) errors.name = nameErr;

  const emailErr = validateEmail(body.email);
  if (emailErr) errors.email = emailErr;

  const pwdErr = validatePassword(body.password, 6);
  if (pwdErr) errors.password = pwdErr;

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateLoginInput(body = {}) {
  const errors = {};
  const emailErr = validateEmail(body.email);
  if (emailErr) errors.email = emailErr;

  if (!body.password || typeof body.password !== 'string') {
    errors.password = 'Password is required';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateCreateUserInput(body = {}) {
  const errors = {};
  const nameErr = validateName(body.name);
  if (nameErr) errors.name = nameErr;

  const emailErr = validateEmail(body.email);
  if (emailErr) errors.email = emailErr;

  const pwdErr = validatePassword(body.password, 6);
  if (pwdErr) errors.password = pwdErr;

  if (body.status && !['active', 'invited', 'disabled'].includes(body.status)) {
    errors.status = 'Status must be active, invited, or disabled';
  }

  if (body.roles && !Array.isArray(body.roles)) {
    errors.roles = 'Roles must be an array of role IDs';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateUpdateUserInput(body = {}) {
  const errors = {};
  if (body.name !== undefined) {
    const nameErr = validateName(body.name);
    if (nameErr) errors.name = nameErr;
  }

  if (body.email !== undefined) {
    const emailErr = validateEmail(body.email);
    if (emailErr) errors.email = emailErr;
  }

  if (body.password) {
    const pwdErr = validatePassword(body.password, 6);
    if (pwdErr) errors.password = pwdErr;
  }

  if (body.status !== undefined && !['active', 'invited', 'disabled'].includes(body.status)) {
    errors.status = 'Status must be active, invited, or disabled';
  }

  if (body.roles !== undefined && !Array.isArray(body.roles)) {
    errors.roles = 'Roles must be an array of role IDs';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateRoleInput(body = {}) {
  const errors = {};
  if (!body.name || typeof body.name !== 'string') {
    errors.name = 'Role name is required';
  } else if (body.name.trim().length < 2) {
    errors.name = 'Role name must be at least 2 characters';
  } else if (body.name.trim().length > 50) {
    errors.name = 'Role name cannot exceed 50 characters';
  }

  if (body.permissions !== undefined && !Array.isArray(body.permissions)) {
    errors.permissions = 'Permissions must be an array of permission keys';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateCompanyInput(body = {}) {
  const errors = {};
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    errors.name = 'Company name is required';
  } else if (body.name.trim().length > 200) {
    errors.name = 'Company name cannot exceed 200 characters';
  }

  if (body.website && typeof body.website === 'string' && body.website.trim().length > 200) {
    errors.website = 'Website URL cannot exceed 200 characters';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateContactInput(body = {}) {
  const errors = {};
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    errors.name = 'Contact name is required';
  } else if (body.name.trim().length > 100) {
    errors.name = 'Contact name cannot exceed 100 characters';
  }

  if (body.email && typeof body.email === 'string' && body.email.trim().length > 0) {
    const emailErr = validateEmail(body.email);
    if (emailErr) errors.email = emailErr;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateLeadInput(body = {}) {
  const errors = {};
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    errors.name = 'Lead name is required';
  } else if (body.name.trim().length > 100) {
    errors.name = 'Lead name cannot exceed 100 characters';
  }

  if (body.email && typeof body.email === 'string' && body.email.trim().length > 0) {
    const emailErr = validateEmail(body.email);
    if (emailErr) errors.email = emailErr;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}



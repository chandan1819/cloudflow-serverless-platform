/**
 * Input sanitization utilities
 */

/**
 * Sanitize filename to prevent path traversal and other security issues
 * @param {string} filename - Original filename
 * @returns {string} Sanitized filename
 */
function sanitizeFilename(filename) {
  if (!filename || typeof filename !== 'string') {
    return 'unnamed_file';
  }
  
  // Remove path separators and dangerous characters
  let sanitized = filename
    .replace(/[\/\\:*?"<>|]/g, '_')  // Replace dangerous characters
    .replace(/\.\./g, '_')           // Remove parent directory references
    .replace(/^\.+/, '')             // Remove leading dots
    .trim();
  
  // Ensure filename is not empty after sanitization
  if (!sanitized) {
    sanitized = 'unnamed_file';
  }
  
  // Limit filename length
  if (sanitized.length > 255) {
    const ext = getFileExtension(sanitized);
    const nameWithoutExt = sanitized.substring(0, sanitized.lastIndexOf('.'));
    sanitized = nameWithoutExt.substring(0, 255 - ext.length - 1) + '.' + ext;
  }
  
  return sanitized;
}

/**
 * Get file extension from filename
 * @param {string} filename - Filename
 * @returns {string} File extension
 */
function getFileExtension(filename) {
  const lastDotIndex = filename.lastIndexOf('.');
  return lastDotIndex > 0 ? filename.substring(lastDotIndex + 1) : '';
}

/**
 * Sanitize S3 key to ensure it's valid
 * @param {string} key - S3 key
 * @returns {string} Sanitized S3 key
 */
function sanitizeS3Key(key) {
  if (!key || typeof key !== 'string') {
    return 'default/unnamed';
  }
  
  // S3 key restrictions
  return key
    .replace(/[^a-zA-Z0-9!_.*'()-\/]/g, '_')  // Allow only safe characters
    .replace(/\/+/g, '/')                      // Remove duplicate slashes
    .replace(/^\/+|\/+$/g, '')                 // Remove leading/trailing slashes
    .substring(0, 1024);                       // Limit key length
}

/**
 * Sanitize text input to prevent XSS and injection attacks
 * @param {string} text - Input text
 * @param {number} maxLength - Maximum allowed length
 * @returns {string} Sanitized text
 */
function sanitizeText(text, maxLength = 1000) {
  if (!text || typeof text !== 'string') {
    return '';
  }
  
  return text
    .trim()
    .substring(0, maxLength)
    .replace(/[<>]/g, '');  // Remove potential HTML tags
}

/**
 * Sanitize array of tags
 * @param {Array} tags - Array of tag strings
 * @param {number} maxTags - Maximum number of tags
 * @param {number} maxTagLength - Maximum length per tag
 * @returns {Array} Sanitized tags array
 */
function sanitizeTags(tags, maxTags = 10, maxTagLength = 50) {
  if (!Array.isArray(tags)) {
    return [];
  }
  
  return tags
    .slice(0, maxTags)
    .map(tag => sanitizeText(tag, maxTagLength))
    .filter(tag => tag.length > 0)
    .map(tag => tag.toLowerCase());
}

/**
 * Validate and sanitize file metadata
 * @param {Object} metadata - File metadata object
 * @returns {Object} Sanitized metadata
 */
function sanitizeFileMetadata(metadata) {
  const sanitized = {};
  
  if (metadata.filename) {
    sanitized.filename = sanitizeFilename(metadata.filename);
  }
  
  if (metadata.description) {
    sanitized.description = sanitizeText(metadata.description, 500);
  }
  
  if (metadata.tags) {
    sanitized.tags = sanitizeTags(metadata.tags);
  }
  
  if (metadata.contentType && typeof metadata.contentType === 'string') {
    sanitized.contentType = metadata.contentType.toLowerCase().trim();
  }
  
  return sanitized;
}

/**
 * Validate MIME type against allowed types
 * @param {string} mimeType - MIME type to validate
 * @param {Array} allowedTypes - Array of allowed MIME types
 * @returns {boolean} Whether MIME type is allowed
 */
function isValidMimeType(mimeType, allowedTypes) {
  if (!mimeType || !Array.isArray(allowedTypes)) {
    return false;
  }
  
  const normalizedMimeType = mimeType.toLowerCase().trim();
  return allowedTypes.some(allowed => {
    if (allowed.endsWith('/*')) {
      // Wildcard matching (e.g., 'image/*')
      const prefix = allowed.slice(0, -2);
      return normalizedMimeType.startsWith(prefix);
    }
    return normalizedMimeType === allowed.toLowerCase();
  });
}

/**
 * Generate safe S3 key for file upload
 * @param {string} fileId - Unique file identifier
 * @param {string} filename - Original filename
 * @param {string} prefix - Key prefix
 * @returns {string} Safe S3 key
 */
function generateSafeS3Key(fileId, filename, prefix = 'uploads') {
  const sanitizedFilename = sanitizeFilename(filename);
  const sanitizedPrefix = sanitizeS3Key(prefix);
  const sanitizedFileId = fileId.replace(/[^a-zA-Z0-9-]/g, '');
  
  return `${sanitizedPrefix}/${sanitizedFileId}/${sanitizedFilename}`;
}

module.exports = {
  sanitizeFilename,
  sanitizeS3Key,
  sanitizeText,
  sanitizeTags,
  sanitizeFileMetadata,
  isValidMimeType,
  generateSafeS3Key,
  getFileExtension
};
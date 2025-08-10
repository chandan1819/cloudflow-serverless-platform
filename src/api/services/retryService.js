const { ApiError } = require('../middleware/errorHandler');

class RetryService {
  /**
   * Execute function with exponential backoff retry
   * @param {Function} fn - Function to execute
   * @param {Object} options - Retry options
   * @returns {Promise<any>} Function result
   */
  async executeWithRetry(fn, options = {}) {
    const {
      maxRetries = 3,
      baseDelay = 1000,
      maxDelay = 10000,
      backoffMultiplier = 2,
      retryCondition = this.defaultRetryCondition
    } = options;

    let lastError;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        
        // Don't retry if this is the last attempt or if retry condition fails
        if (attempt === maxRetries || !retryCondition(error)) {
          throw error;
        }
        
        // Calculate delay with exponential backoff
        const delay = Math.min(
          baseDelay * Math.pow(backoffMultiplier, attempt),
          maxDelay
        );
        
        console.warn(`Attempt ${attempt + 1} failed, retrying in ${delay}ms:`, error.message);
        
        await this.sleep(delay);
      }
    }
    
    throw lastError;
  }

  /**
   * Default retry condition - retry on transient errors
   * @param {Error} error - Error to check
   * @returns {boolean} Whether to retry
   */
  defaultRetryCondition(error) {
    // Don't retry on client errors (4xx)
    if (error instanceof ApiError && error.statusCode >= 400 && error.statusCode < 500) {
      return false;
    }
    
    // Retry on AWS service errors that are typically transient
    const retryableAwsErrors = [
      'ThrottlingException',
      'ProvisionedThroughputExceededException',
      'ServiceUnavailable',
      'InternalServerError',
      'RequestTimeout',
      'NetworkingError'
    ];
    
    if (error.code && retryableAwsErrors.includes(error.code)) {
      return true;
    }
    
    // Retry on network errors
    if (error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT') {
      return true;
    }
    
    // Retry on 5xx HTTP errors
    if (error.statusCode >= 500) {
      return true;
    }
    
    return false;
  }

  /**
   * Sleep for specified milliseconds
   * @param {number} ms - Milliseconds to sleep
   * @returns {Promise<void>}
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Execute function with circuit breaker pattern
   * @param {Function} fn - Function to execute
   * @param {Object} options - Circuit breaker options
   * @returns {Promise<any>} Function result
   */
  async executeWithCircuitBreaker(fn, options = {}) {
    const {
      failureThreshold = 5,
      resetTimeout = 60000,
      monitoringPeriod = 60000
    } = options;

    // In a real implementation, this would use a persistent store
    // For now, we'll use a simple in-memory implementation
    const circuitState = this.getCircuitState(fn.name);
    
    // Check if circuit is open
    if (circuitState.state === 'OPEN') {
      if (Date.now() - circuitState.lastFailureTime < resetTimeout) {
        throw new ApiError(
          'Circuit breaker is OPEN - service temporarily unavailable',
          503,
          'CIRCUIT_BREAKER_OPEN'
        );
      } else {
        // Move to half-open state
        circuitState.state = 'HALF_OPEN';
      }
    }
    
    try {
      const result = await fn();
      
      // Success - reset circuit breaker
      if (circuitState.state === 'HALF_OPEN') {
        circuitState.state = 'CLOSED';
        circuitState.failureCount = 0;
      }
      
      return result;
    } catch (error) {
      circuitState.failureCount++;
      circuitState.lastFailureTime = Date.now();
      
      // Open circuit if failure threshold exceeded
      if (circuitState.failureCount >= failureThreshold) {
        circuitState.state = 'OPEN';
      }
      
      throw error;
    }
  }

  /**
   * Get circuit breaker state for a function
   * @param {string} functionName - Function name
   * @returns {Object} Circuit state
   */
  getCircuitState(functionName) {
    if (!this.circuitStates) {
      this.circuitStates = new Map();
    }
    
    if (!this.circuitStates.has(functionName)) {
      this.circuitStates.set(functionName, {
        state: 'CLOSED',
        failureCount: 0,
        lastFailureTime: 0
      });
    }
    
    return this.circuitStates.get(functionName);
  }

  /**
   * Execute function with timeout
   * @param {Function} fn - Function to execute
   * @param {number} timeoutMs - Timeout in milliseconds
   * @returns {Promise<any>} Function result
   */
  async executeWithTimeout(fn, timeoutMs = 30000) {
    return Promise.race([
      fn(),
      new Promise((_, reject) => {
        setTimeout(() => {
          reject(new ApiError(
            `Operation timed out after ${timeoutMs}ms`,
            408,
            'OPERATION_TIMEOUT'
          ));
        }, timeoutMs);
      })
    ]);
  }
}

module.exports = new RetryService();
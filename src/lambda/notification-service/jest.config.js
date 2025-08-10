module.exports = {
    testEnvironment: 'node',
    collectCoverage: true,
    coverageDirectory: 'coverage',
    coverageReporters: ['text', 'lcov', 'html'],
    collectCoverageFrom: [
        'index.js',
        '!coverage/**',
        '!node_modules/**',
        '!jest.config.js'
    ],
    coverageThreshold: {
        global: {
            branches: 70,
            functions: 80,
            lines: 80,
            statements: 80
        }
    },
    testMatch: [
        '**/__tests__/**/*.test.js'
    ],
    setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
    verbose: true
};
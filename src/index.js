const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VAULT_DIR = path.join(process.env.HOME || process.env.USERPROFILE, '.envvault');
const ENCRYPTION_KEY_FILE = path.join(VAULT_DIR, '.key');

// Ensure vault directory exists
if (!fs.existsSync(VAULT_DIR)) {
  fs.mkdirSync(VAULT_DIR, { recursive: true });
}

// Generate or load encryption key
function getEncryptionKey() {
  if (fs.existsSync(ENCRYPTION_KEY_FILE)) {
    return fs.readFileSync(ENCRYPTION_KEY_FILE, 'utf8').trim();
  }
  const key = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(ENCRYPTION_KEY_FILE, key);
  return key;
}

// Encrypt text
function encrypt(text) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(key, 'hex').slice(0, 32), iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

// Decrypt text
function decrypt(encryptedText) {
  const key = getEncryptionKey();
  const [ivHex, encrypted] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(key, 'hex').slice(0, 32), iv);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

// Parse .env file
function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const vars = {};
  content.split('\n').forEach(line => {
    line = line.trim();
    if (line && !line.startsWith('#')) {
      const [key, ...valueParts] = line.split('=');
      if (key) {
        vars[key.trim()] = valueParts.join('=').trim().replace(/^["']|["']$/g, '');
      }
    }
  });
  return vars;
}

// Write .env file
function writeEnvFile(filePath, vars) {
  const content = Object.entries(vars)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n') + '\n';
  fs.writeFileSync(filePath, content);
}

// Generate .env.example from vars
function generateExample(vars) {
  return Object.keys(vars)
    .map(k => `${k}=YOUR_VALUE_HERE`)
    .join('\n') + '\n';
}

// Scan code for env var references
function scanForEnvVars(dir) {
  const found = new Set();
  const patterns = [
    /process\.env\.([A-Z_][A-Z0-9_]*)/g,
    /os\.environ\[["']([A-Z_][A-Z0-9_]*)["']\]/g,
    /os\.getenv\(["']([A-Z_][A-Z0-9_]*)["']/g,
    /ENV\[["']([A-Z_][A-Z0-9_]*)["']\]/g,
    /getenv\(["']([A-Z_][A-Z0-9_]*)["']/g,
  ];

  function walkDir(currentPath) {
    if (!fs.existsSync(currentPath)) return;
    const items = fs.readdirSync(currentPath, { withFileTypes: true });
    
    for (const item of items) {
      const fullPath = path.join(currentPath, item.name);
      
      if (item.isDirectory()) {
        if (!['node_modules', '.git', 'dist', 'build', '__pycache__'].includes(item.name)) {
          walkDir(fullPath);
        }
      } else if (item.isFile() && /\.(js|ts|jsx|tsx|py|rb|go|rs|java|cs|php|sh|yml|yaml|toml)$/i.test(item.name)) {
        try {
          const content = fs.readFileSync(fullPath, 'utf8');
          for (const pattern of patterns) {
            let match;
            while ((match = pattern.exec(content)) !== null) {
              found.add(match[1]);
            }
          }
        } catch (e) {
          // Skip unreadable files
        }
      }
    }
  }

  walkDir(dir);
  return Array.from(found);
}

// Check which vars are missing
function findMissingVars(projectDir, envVars) {
  const codeVars = scanForEnvVars(projectDir);
  const envKeys = new Set(Object.keys(envVars));
  return codeVars.filter(v => !envKeys.has(v));
}

// Git hook installer
function installGitHook(repoDir) {
  const hookDir = path.join(repoDir, '.git', 'hooks');
  if (!fs.existsSync(hookDir)) {
    console.log('Not a git repository.');
    return false;
  }

  const preCommitHook = `#!/bin/sh
# EnvVault pre-commit hook — prevent .env commits
if git diff --cached --name-only | grep -E '\\.env$' | grep -v '\\.env\\.example$'; then
  echo "❌ Error: You're trying to commit a .env file!"
  echo "Run: envvault export > .env.example"
  echo "Or: git reset HEAD .env"
  exit 1
fi
`;

  const hookPath = path.join(hookDir, 'pre-commit');
  fs.writeFileSync(hookPath, preCommitHook);
  fs.chmodSync(hookPath, '755');
  return true;
}

module.exports = {
  encrypt,
  decrypt,
  parseEnvFile,
  writeEnvFile,
  generateExample,
  scanForEnvVars,
  findMissingVars,
  installGitHook,
  VAULT_DIR,
};

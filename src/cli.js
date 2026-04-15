#!/usr/bin/env node

const { Command } = require('commander');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');
const {
  encrypt, decrypt, parseEnvFile, writeEnvFile,
  generateExample, findMissingVars, installGitHook,
  VAULT_DIR
} = require('./index');

const program = new Command();

program
  .name('envvault')
  .description('Simple, secure environment variable manager')
  .version('1.0.0');

// envvault init
program
  .command('init')
  .description('Initialize EnvVault in current directory')
  .action(() => {
    const envExample = path.join(process.cwd(), '.env.example');
    if (!fs.existsSync(envExample)) {
      fs.writeFileSync(envExample, '# Add your environment variables here\n# MY_API_KEY=YOUR_VALUE_HERE\n');
      console.log(chalk.green('✅ Created .env.example'));
    } else {
      console.log(chalk.yellow('⚠️  .env.example already exists'));
    }
    console.log(chalk.blue('🔐 EnvVault initialized!'));
  });

// envvault add KEY=VALUE
program
  .command('add <keyvalue>')
  .description('Add an environment variable (KEY=VALUE)')
  .action((keyvalue) => {
    const [key, ...valueParts] = keyvalue.split('=');
    const value = valueParts.join('=');
    
    if (!key || !value) {
      console.log(chalk.red('❌ Format: envvault add KEY=VALUE'));
      return;
    }

    const envFile = path.join(process.cwd(), '.env');
    const vars = parseEnvFile(envFile);
    vars[key.trim()] = value.trim();
    writeEnvFile(envFile, vars);
    
    // Also store encrypted in vault
    const vaultFile = path.join(VAULT_DIR, `${path.basename(process.cwd())}.env.enc`);
    const envContent = fs.readFileSync(envFile, 'utf8');
    fs.writeFileSync(vaultFile, encrypt(envContent));
    
    console.log(chalk.green(`✅ Added ${key.trim()} to .env and vault`));
  });

// envvault list
program
  .command('list')
  .alias('ls')
  .description('List all environment variables')
  .action(() => {
    const envFile = path.join(process.cwd(), '.env');
    const vars = parseEnvFile(envFile);
    
    if (Object.keys(vars).length === 0) {
      console.log(chalk.yellow('⚠️  No .env file found. Run: envvault init'));
      return;
    }

    console.log(chalk.blue('🔐 Environment Variables:\n'));
    Object.entries(vars).forEach(([k, v]) => {
      const masked = v.length > 8 ? v.substring(0, 4) + '••••' + v.substring(v.length - 4) : '••••';
      console.log(`  ${chalk.green(k)} = ${chalk.gray(masked)}`);
    });
  });

// envvault missing
program
  .command('missing')
  .description('Find env vars referenced in code but not in .env')
  .action(() => {
    const envFile = path.join(process.cwd(), '.env');
    const vars = parseEnvFile(envFile);
    const missing = findMissingVars(process.cwd(), vars);
    
    if (missing.length === 0) {
      console.log(chalk.green('✅ All env vars are defined!'));
    } else {
      console.log(chalk.red(`❌ Missing ${missing.length} env vars:\n`));
      missing.forEach(v => console.log(`  ${chalk.yellow(v)}`));
    }
  });

// envvault example
program
  .command('example')
  .description('Generate .env.example from current .env')
  .action(() => {
    const envFile = path.join(process.cwd(), '.env');
    const vars = parseEnvFile(envFile);
    
    if (Object.keys(vars).length === 0) {
      console.log(chalk.red('❌ No .env file found'));
      return;
    }

    const example = generateExample(vars);
    const exampleFile = path.join(process.cwd(), '.env.example');
    fs.writeFileSync(exampleFile, example);
    console.log(chalk.green(`✅ Generated .env.example with ${Object.keys(vars).length} vars`));
  });

// envvault export
program
  .command('export')
  .description('Export env vars to stdout (for piping)')
  .action(() => {
    const envFile = path.join(process.cwd(), '.env');
    const vars = parseEnvFile(envFile);
    Object.entries(vars).forEach(([k, v]) => {
      console.log(`${k}=${v}`);
    });
  });

// envvault env <name>
program
  .command('env <name>')
  .description('Switch environment (dev/staging/prod)')
  .action((name) => {
    const envFile = path.join(process.cwd(), `.env.${name}`);
    const targetFile = path.join(process.cwd(), '.env');
    
    if (!fs.existsSync(envFile)) {
      console.log(chalk.red(`❌ No .env.${name} file found`));
      console.log(chalk.yellow(`Create it with: envvault add KEY=VALUE > .env.${name}`));
      return;
    }

    fs.copyFileSync(envFile, targetFile);
    console.log(chalk.green(`✅ Switched to ${name} environment`));
  });

// envvault hook
program
  .command('hook')
  .description('Install git hook to prevent .env commits')
  .action(() => {
    if (installGitHook(process.cwd())) {
      console.log(chalk.green('✅ Git hook installed! .env files will be blocked from commits'));
    }
  });

// envvault sync
program
  .command('sync')
  .description('Sync encrypted env to vault (for team sharing)')
  .action(() => {
    const envFile = path.join(process.cwd(), '.env');
    if (!fs.existsSync(envFile)) {
      console.log(chalk.red('❌ No .env file found'));
      return;
    }

    const content = fs.readFileSync(envFile, 'utf8');
    const encrypted = encrypt(content);
    const projectName = path.basename(process.cwd());
    const syncFile = path.join(VAULT_DIR, `${projectName}.env.enc`);
    fs.writeFileSync(syncFile, encrypted);
    
    console.log(chalk.green(`✅ Synced ${projectName} to vault`));
    console.log(chalk.blue(`📁 Vault: ${syncFile}`));
  });

// envvault import <file>
program
  .command('import <file>')
  .description('Import encrypted env file')
  .action((file) => {
    if (!fs.existsSync(file)) {
      console.log(chalk.red(`❌ File not found: ${file}`));
      return;
    }

    try {
      const encrypted = fs.readFileSync(file, 'utf8');
      const decrypted = decrypt(encrypted);
      const envFile = path.join(process.cwd(), '.env');
      fs.writeFileSync(envFile, decrypted);
      console.log(chalk.green('✅ Imported and decrypted env file'));
    } catch (e) {
      console.log(chalk.red('❌ Failed to decrypt. Wrong key?'));
    }
  });

program.parse();

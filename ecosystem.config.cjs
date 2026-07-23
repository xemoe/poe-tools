// PM2 config — serves tools/ on 127.0.0.1:8321 behind portless (https://poe-tools.local).
module.exports = {
  apps: [
    {
      name: 'poe-tools',
      cwd: __dirname,
      script: 'scripts/serve.mjs',
      env: { PORT: '8321' },
    },
  ],
};

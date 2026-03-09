module.exports = {
  apps: [
    {
      name: "newsletter-ai",
      script: "npx",
      args: "tsx src/scheduler.ts",
      cwd: "/Users/laurenimrie/Coding/newsletter-ai",
      env_file: ".env",
      restart_delay: 5000,
      autorestart: true,
    },
  ],
};

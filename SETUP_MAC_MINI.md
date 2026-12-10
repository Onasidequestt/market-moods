# Market Moods on the Mac mini

## Set up (once)
1. Install Node (the LTS version) from https://nodejs.org if it isn't on the Mini yet.
2. Open Terminal and paste this one line:
       cd ~ && curl -fL -o mm.zip https://github.com/Onasidequestt/market-moods/archive/refs/heads/main.zip && unzip -q mm.zip && mv market-moods-main MARKET_MOODS && rm mm.zip && sh MARKET_MOODS/tools/mini_setup.sh
   If it asks to install developer tools, click Install, then paste:
       sh ~/MARKET_MOODS/tools/mini_setup.sh
3. It prints the site's address, for example http://192.168.1.20:8080. Open it on any computer in the office.

## What runs on the Mini
- Stock prices: every 2 minutes while the market is open.
- Companies grid: every 15 minutes while the market is open.
- Economy data: every 3 minutes while futures trade (Sunday evening to Friday).
- The website on port 8080.
- A keep-awake job, so the Mini doesn't sleep.
Everything starts again by itself after a restart, once you are logged in.
Leave the Mini on, plugged in and connected to the internet.

## How it updates
Each refresh downloads fresh data into MARKET_MOODS/data, checks it, and the website shows it straight away.
Nothing has to be published: the Mini is the host.

## If something looks wrong
- Logs are in ~/MARKET_MOODS/logs.
- Run the setup line again to restart everything.
- To stop everything:  sh ~/MARKET_MOODS/tools/mini_setup.sh --remove

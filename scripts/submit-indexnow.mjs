// Submits all public canonical URLs to IndexNow (Bing, Copilot, ChatGPT Search, Yandex).
// Run after Vercel deploys: `node scripts/submit-indexnow.mjs`

const HOST = 'www.ethasfishfarms.com';
const KEY = 'e7a5f154fa2a4c8b9e1d3f6a8c2b4e90';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;

const URL_LIST = [
  `https://${HOST}/`,
  `https://${HOST}/shop`,
  `https://${HOST}/services`,
  `https://${HOST}/farm`,
  `https://${HOST}/contact`,
  `https://${HOST}/blog`,
  `https://${HOST}/blog/tilapia-price-kenya`,
  `https://${HOST}/blog/buy-tilapia-fingerlings-kisumu-kenya`,
  `https://${HOST}/blog/how-to-start-a-fish-farm-in-kenya`,
  `https://${HOST}/blog/tilapia-farming-cost-kenya`,
  `https://${HOST}/track`,
  `https://${HOST}/llms.txt`
];

async function main() {
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: HOST,
      key: KEY,
      keyLocation: KEY_LOCATION,
      urlList: URL_LIST
    })
  });
  const text = await res.text();
  console.log(`IndexNow response: HTTP ${res.status} ${res.statusText}`);
  if (text) console.log(text);
  if (!res.ok) process.exit(1);
}

main().catch((err) => {
  console.error('IndexNow submission failed:', err);
  process.exit(1);
});

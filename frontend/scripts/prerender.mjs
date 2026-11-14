import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import React from 'react';
import { PassThrough } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { createServer, loadEnv } from 'vite';

const root = resolve(import.meta.dirname, '..');
const outputDirectory = resolve(root, 'dist');
const siteUrl = (loadEnv('production', root, 'VITE_').VITE_SITE_URL || 'https://hackradar-nine.vercel.app').replace(/\/$/, '');
const pageMetadata = {
  '/': ['HackRadar | Find Hackathons Before They Close', 'Discover public hackathons from multiple platforms in one searchable directory. Filter by deadline, platform, location, status, and theme.'],
  '/hackathons': ['Find Hackathons | Search and Filter | HackRadar', 'Search and filter public hackathons by deadline, platform, location, status, and theme. Confirm event details with the original organizer.'],
  '/hackathons/ai': ['AI Hackathons | HackRadar', 'Browse hackathons focused on artificial intelligence and related themes. Check each organizer page for current dates and eligibility.'],
  '/hackathons/web3': ['Web3 Hackathons | HackRadar', 'Browse hackathons focused on Web3 and blockchain themes. Check each organizer page for current dates and eligibility.'],
  '/hackathons/online': ['Online Hackathons | HackRadar', 'Browse online hackathons you can join remotely. Check each organizer page for current dates and eligibility.'],
  '/hackathons/india': ['Hackathons in India | HackRadar', 'Browse public hackathon listings tagged for India. Check each organizer page for current dates, location, and eligibility.'],
  '/hackathons/closing-soon': ['Closing Soon Hackathons | HackRadar', 'Browse hackathons with upcoming deadlines. Confirm the current deadline on the organizer’s original page.'],
  '/about': ['About HackRadar | Hackathon Discovery', 'Learn about HackRadar, a community-developed public directory for discovering hackathons and technical opportunities.'],
  '/organizers': ['For Hackathon Organizers | HackRadar', 'Learn how HackRadar discovers public event listings and helps participants find hackathons.'],
  '/transparency': ['How HackRadar Works | Data Transparency', 'See how HackRadar discovers, normalizes, and presents public hackathon listing data.'],
  '/impact': ['Project Activity | HackRadar', 'Explore public HackRadar project activity and community contribution information.'],
  '/roadmap': ['HackRadar Roadmap', 'Explore the HackRadar project roadmap and planned improvements.'],
  '/governance': ['HackRadar Governance and Contributions', 'Read about HackRadar’s community governance and contribution practices.'],
  '/docs': ['HackRadar Documentation', 'Read documentation for using and contributing to HackRadar.'],
  '/join': ['Contribute to HackRadar | Join the Project', 'Apply to contribute to HackRadar across engineering, design, documentation, testing, data, and community work.'],
  '/contributors': ['HackRadar Contributors', 'Meet people contributing to the open HackRadar project.'],
  '/leaderboard': ['HackRadar Fellowship Leaderboard', 'See the public HackRadar Fellowship contribution leaderboard.'],
  '/submit': ['Suggest a Hackathon Listing | HackRadar', 'Learn how to share a missing public hackathon listing or source with the HackRadar project.'],
  '/api': ['HackRadar Public API Documentation', 'Learn about the public HackRadar API and its hackathon discovery data.'],
  '/faq': ['HackRadar FAQ | Hackathon Discovery', 'Answers about finding public hackathons, checking event details, and contributing to HackRadar.'],
  '/privacy': ['Privacy Policy | HackRadar', 'How HackRadar handles contributor applications, operational data, cookies, third-party services, and privacy requests.'],
  '/terms': ['Terms of Service | HackRadar', 'Terms for using HackRadar’s public hackathon directory, listings, and third-party links.'],
};
const pageModules = ['Index', 'Hackathons', 'HackathonDetail', 'SeoHackathons', 'Submit', 'Api', 'Transparency', 'Roadmap', 'Docs', 'Governance', 'Impact', 'NotFound', 'About', 'Organizers', 'Join', 'Contributors', 'Leaderboard', 'Privacy', 'Terms', 'Faq'];
const server = await createServer({ configFile: resolve(root, 'vite.config.ts'), mode: 'production', server: { middlewareMode: true }, appType: 'custom' });

function replaceTag(html, pattern, value) {
  if (!pattern.test(html)) throw new Error(`Could not update prerendered metadata matching ${pattern}`);
  return html.replace(pattern, value);
}

function renderApp(element) {
  return new Promise((resolveHtml, rejectHtml) => {
    let html = '';
    const stream = renderToPipeableStream(element, {
      onAllReady() {
        const output = new PassThrough();
        output.on('data', (chunk) => { html += chunk.toString(); });
        output.on('end', () => resolveHtml(html));
        output.on('error', rejectHtml);
        stream.pipe(output);
      },
      onShellError: rejectHtml,
      onError: (error) => rejectHtml(error),
    });
  });
}

try {
  const { default: App } = await server.ssrLoadModule('/src/App.tsx');
  await Promise.all(pageModules.map((name) => server.ssrLoadModule(`/src/pages/${name}.tsx`)));
  const sourceHtml = await readFile(resolve(outputDirectory, 'index.html'), 'utf8');

  for (const [path, [title, description]] of Object.entries(pageMetadata)) {
    const body = await renderApp(React.createElement(StaticRouter, { location: path }, React.createElement(App)));
    const canonical = `${siteUrl}${path}`;
    let html = sourceHtml;
    html = replaceTag(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
    html = replaceTag(html, /<meta name="description" content="[^"]*"\s*\/?\s*>/, `<meta name="description" content="${description}" />`);
    html = replaceTag(html, /<link rel="canonical" href="[^"]*"\s*\/?\s*>/, `<link rel="canonical" href="${canonical}" />`);
    html = replaceTag(html, /<meta property="og:title" content="[^"]*"\s*\/?\s*>/, `<meta property="og:title" content="${title}" />`);
    html = replaceTag(html, /<meta property="og:description" content="[^"]*"\s*\/?\s*>/, `<meta property="og:description" content="${description}" />`);
    html = replaceTag(html, /<meta property="og:url" content="[^"]*"\s*\/?\s*>/, `<meta property="og:url" content="${canonical}" />`);
    html = replaceTag(html, /<meta name="twitter:title" content="[^"]*"\s*\/?\s*>/, `<meta name="twitter:title" content="${title}" />`);
    html = replaceTag(html, /<meta name="twitter:description" content="[^"]*"\s*\/?\s*>/, `<meta name="twitter:description" content="${description}" />`);
    html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
    const outputFile = path === '/' ? resolve(outputDirectory, 'index.html') : resolve(outputDirectory, path.slice(1), 'index.html');
    await mkdir(dirname(outputFile), { recursive: true });
    await writeFile(outputFile, html);
  }
} finally {
  await server.close();
}

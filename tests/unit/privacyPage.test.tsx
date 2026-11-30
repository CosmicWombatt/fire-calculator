import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { PrivacyPage } from '../../src/features/SitePages'

test('Privacy renders the specified copy, headings, emphasis and contact links', () => {
  const html = renderToStaticMarkup(
    <PrivacyPage browserOptOut={false} checked={true} saved={true} onUsageCountsChange={() => undefined} />,
  )
  const textContent = (markup: string) => markup.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'")

  expect([...html.matchAll(/<h1>(.*?)<\/h1>/g)].map(([, content]) => textContent(content))).toEqual(['Privacy'])
  expect([...html.matchAll(/<h2(?: [^>]*)?>(.*?)<\/h2>/g)].map(([, content]) => textContent(content))).toEqual([
    'Your figures stay on your device',
    'What is saved on this device',
    'Usage counts',
    'Hosting',
    'Donations through Ko-fi',
    'Emails',
    'How these details are used',
  ])
  expect([...html.matchAll(/<p>(.*?)<\/p>/g)].map(([, content]) => textContent(content))).toEqual([
    'Last updated 30 November 2026.',
    'The calculators run entirely in your browser. The figures you enter and your results are never sent to Ocker Calcs or anyone else, and nobody who runs the site can see them.',
    "After your first edit, each calculator saves your figures in this browser's local storage, so they're still there next time. The calculator then says Saved on this device.",
    "Your saved figures stay until you reset that calculator or clear this site's data in your browser. Each calculator's reset deletes its saved figures.",
    "Saved figures aren't encrypted. Anyone using this browser profile can see them.",
    'If you turn usage counts off, that choice is saved on this device too. It holds no identifier.',
    'No cookies are used.',
    "Files you download from a calculator are made on this device. They contain the figures you entered and aren't sent anywhere.",
    "This site counts page visits, the website that linked to it (if any), which result sections are opened, exports, resets and errors, to see how the calculators are used. The figures you enter, your results and your household details are never sent. No cookies are used, and nothing that identifies you is stored on this device. The counts go to GoatCounter, which stores them in Finland and Germany. GoatCounter records the visitor's country, but doesn't store IP addresses, and it forgets which browser sent a count after 8 hours.",
    'The site is hosted on Cloudflare Pages. Like any web host, Cloudflare receives your IP address and browser details when your browser loads the site. Cloudflare Web Analytics, which would add a script to the page, is turned off for this site. Cloudflare still handles each request and keeps its own records under its privacy policy.',
    "The Donate on Ko-fi link opens Ko-fi, a separate website run by Ko-fi Labs Limited in the United Kingdom. Nothing from the calculators is sent with the link. If you donate, Ko-fi's privacy policy applies. Ko-fi collects your payment details and identifiers, IP address, device data and cookies, including advertising cookies, keeps purchase records for 7 years, and may transfer data outside the UK and EEA. Ko-fi may share your name, email address, the amount and any message you write with the person who runs Ocker Calcs.",
    "If you email ockercalcs@gmail.com, your email is kept in a Gmail account, and Google's terms and privacy policy apply.",
    "The person who runs Ocker Calcs uses donor and email details only to reply or to say thanks. They're never shared or sold. To have the copy held by the person who runs Ocker Calcs deleted, email ockercalcs@gmail.com. Ko-fi keeps its own records under its privacy policy.",
  ])
  expect([...html.matchAll(/<strong>(.*?)<\/strong>/g)].map(([, content]) => content)).toEqual([
    'Saved on this device',
    'Donate on Ko-fi',
  ])
  const contactLink = '<a href="mailto:ockercalcs@gmail.com">ockercalcs@gmail.com</a>'
  expect(html.match(/<a\b[^>]*>.*?<\/a>/g)).toEqual([contactLink, contactLink])
})

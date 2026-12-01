import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { PrivacyPage } from '../../src/features/SitePages'

test('Privacy renders the specified copy, headings, emphasis and usage-counts checkbox', () => {
  const html = renderToStaticMarkup(
    <PrivacyPage browserOptOut={false} checked={true} saved={true} onUsageCountsChange={() => undefined} />,
  )
  const textContent = (markup: string) => markup.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'")

  expect([...html.matchAll(/<h1>(.*?)<\/h1>/g)].map(([, content]) => textContent(content))).toEqual(['Privacy'])
  expect([...html.matchAll(/<h2(?: [^>]*)?>(.*?)<\/h2>/g)].map(([, content]) => textContent(content))).toEqual([
    'Your figures stay on your device',
    'What is saved on this device',
    'Usage counts',
    'Donations through Ko-fi',
  ])
  expect([...html.matchAll(/<p>(.*?)<\/p>/g)].map(([, content]) => textContent(content))).toEqual([
    'Last updated 1 December 2026.',
    'The calculators run entirely in your browser. The figures you enter and your results are never sent to Ocker Calcs or anyone else, and nobody who runs the site can see them.',
    "After your first edit, each calculator saves your figures in this browser's local storage, so they're still there next time. The calculator then says Saved on this device.",
    "Your saved figures stay until you reset that calculator or clear this site's data in your browser. Each calculator's reset deletes its saved figures.",
    "Saved figures aren't encrypted. Anyone using this browser profile can see them.",
    'If you turn usage counts off, that choice is saved on this device too. It holds no identifier.',
    'No cookies are used.',
    "Files you download from a calculator are made on this device. They contain the figures you entered and aren't sent anywhere.",
    "This site counts page visits, the website that linked to it (if any), which result sections are opened, exports, resets and errors, to see how the calculators are used. The figures you enter, your results and your household details are never sent. No cookies are used, and nothing that identifies you is stored on this device. The counts go to GoatCounter, which stores them in Finland and Germany. GoatCounter records the visitor's country, but doesn't store IP addresses, and it forgets which browser sent a count after 8 hours.",
    "The Donate on Ko-fi link opens Ko-fi, a separate website run by Ko-fi Labs Limited in the United Kingdom. Nothing from the calculators is sent with the link. If you donate, Ko-fi's privacy policy applies. Ko-fi collects your payment details and identifiers, IP address, device data and cookies, including advertising cookies, keeps purchase records for 7 years, and may transfer data outside the UK and EEA. Ko-fi may share your name, email address, the amount and any message you write with the person who runs Ocker Calcs.",
  ])
  expect([...html.matchAll(/<strong>(.*?)<\/strong>/g)].map(([, content]) => content)).toEqual([
    'Saved on this device',
    'Donate on Ko-fi',
  ])
  expect(html).not.toMatch(/Cloudflare|Gmail|Google/i)
  expect(html).not.toContain('<a ')
  expect(html).toMatch(/<label class="checkbox-control"><input (?=[^>]*type="checkbox")(?=[^>]*checked="")[^>]*\/>Send usage counts<\/label>/)
})

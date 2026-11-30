import type { ReactNode } from 'react'
import { RULE_REFRESH } from '../engine'
import { routes, type ProductView } from '../routes'
import { changes } from './changes'
import { formatDate } from './formatDate'

const contactAddress = 'ockercalcs@gmail.com'
export const REPORT_PROBLEM_URL = `mailto:${contactAddress}?subject=Ocker%20Calcs%20problem%20report`

type Navigate = (view: ProductView) => void

export function RouteLink({ to, onFollow, children }: {
  to: ProductView
  onFollow: () => void
  children: ReactNode
}) {
  return <a href={routes[to].path} onClick={(event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onFollow()
  }}>{children}</a>
}

export function SiteFooter({ onNavigate }: { onNavigate: Navigate }) {
  return <footer className="site-footer">
    <RouteLink to="terms" onFollow={() => onNavigate('terms')}>Terms</RouteLink>
    <span aria-hidden="true">·</span>
    <RouteLink to="privacy" onFollow={() => onNavigate('privacy')}>Privacy</RouteLink>
    <span aria-hidden="true">·</span>
    <RouteLink to="changes" onFollow={() => onNavigate('changes')}>Changes</RouteLink>
    <span aria-hidden="true">·</span>
    <a href={REPORT_PROBLEM_URL}>Report a problem</a>
  </footer>
}

export function TermsPage({ onNavigate, onOpenChecks }: { onNavigate: Navigate; onOpenChecks: () => void }) {
  return <main className="about-page site-page" id="main-content" tabIndex={-1}>
    <h1>Terms of use</h1>
    <p>Last updated 30 November 2026.</p>
    <p>Ocker Calcs is a free website with two calculators, the FIRE Planner and Debt Recycling. By using it, you agree to these terms.</p>

    <h2>Free to use</h2>
    <p>Ocker Calcs is free. There are no accounts, ads or paid features. It is provided as is, and it can change or stop at any time.</p>

    <h2>Estimates, not advice</h2>
    <p>The calculators give estimates based only on the figures and assumptions you enter. Actual results will differ. They're estimates, not personal financial, tax or credit advice. They don't recommend any strategy or financial product, and they don't consider your wider objectives, financial situation or needs.</p>
    <p>These calculators aren't intended to be relied on when making a decision about a financial product. Before making a financial decision, consider getting advice from a licensed financial adviser (an Australian financial services licensee), and for tax, a registered tax agent.</p>
    <p>The calculators are for Australian residents for tax purposes.</p>

    <h2>Government rules</h2>
    <p>The tax, super and Age Pension rules are current to {formatDate(RULE_REFRESH.lastConfirmedRefresh, true, 'long')}. Rules change, and a change may not be included straight away. The results show this date, and say so when the rules may be out of date.</p>

    <h2>Your figures and decisions</h2>
    <p>You're responsible for the figures you enter and for the decisions you make.</p>

    <h2>Mistakes and liability</h2>
    <p>The calculators are tested, as described in <RouteLink to="about" onFollow={onOpenChecks}>How the calculators have been checked</RouteLink>, but they can still contain mistakes. Corrections that change results are listed on the <RouteLink to="changes" onFollow={() => onNavigate('changes')}>Changes</RouteLink> page.</p>
    <p>To the extent permitted by law, the person who runs Ocker Calcs isn't liable for any loss or damage arising from your use of the site or its results.</p>
    <p>Nothing in these terms excludes, restricts or changes any right you have under the Australian Consumer Law or the ASIC Act that can't lawfully be excluded, restricted or changed.</p>

    <h2>Donations</h2>
    <p>Donations through Ko-fi are optional gifts. They don't buy advice, support or features, and they aren't tax deductible. Ko-fi's own terms apply on its website.</p>

    <h2>Who runs Ocker Calcs</h2>
    <p>Ocker Calcs is run by an individual, not a company. Contact: <a href={`mailto:${contactAddress}`}>{contactAddress}</a>. Replies cover how the calculators work and problems with them. They never cover what to do with your money, super, loan or tax.</p>

    <h2>Changes to these terms</h2>
    <p>These terms can change. The date at the top shows when they last changed.</p>
  </main>
}

export function PrivacyPage({ browserOptOut, checked, saved, onUsageCountsChange }: {
  browserOptOut: boolean
  checked: boolean
  saved: boolean
  onUsageCountsChange: (on: boolean) => void
}) {
  return <main className="about-page site-page" id="main-content" tabIndex={-1}>
    <h1>Privacy</h1>
    <p>Last updated 30 November 2026.</p>

    <h2>Your figures stay on your device</h2>
    <p>The calculators run entirely in your browser. The figures you enter and your results are never sent to Ocker Calcs or anyone else, and nobody who runs the site can see them.</p>

    <h2>What is saved on this device</h2>
    <p>After your first edit, each calculator saves your figures in this browser's local storage, so they're still there next time. The calculator then says <strong>Saved on this device</strong>.</p>
    <p>Your saved figures stay until you reset that calculator or clear this site's data in your browser. Each calculator's reset deletes its saved figures.</p>
    <p>Saved figures aren't encrypted. Anyone using this browser profile can see them.</p>
    <p>If you turn usage counts off, that choice is saved on this device too. It holds no identifier.</p>
    <p>No cookies are used.</p>
    <p>Files you download from a calculator are made on this device. They contain the figures you entered and aren't sent anywhere.</p>

    <section className="privacy-usage-counts" id="privacy-usage-counts" aria-labelledby="privacy-usage-counts-heading">
      <h2 id="privacy-usage-counts-heading">Usage counts</h2>
      <p>This site counts page visits, the website that linked to it (if any), which result sections are opened, exports, resets and errors, to see how the calculators are used. The figures you enter, your results and your household details are never sent. No cookies are used, and nothing that identifies you is stored on this device. The counts go to GoatCounter, which stores them in Finland and Germany. GoatCounter records the visitor's country, but doesn't store IP addresses, and it forgets which browser sent a count after 8 hours.</p>
      <label className="checkbox-control">
        <input
          type="checkbox"
          checked={checked && !browserOptOut}
          disabled={browserOptOut}
          aria-describedby={browserOptOut ? 'privacy-usage-counts-disabled' : undefined}
          onChange={(event) => onUsageCountsChange(event.currentTarget.checked)}
        />
        Send usage counts
      </label>
      {browserOptOut && <p id="privacy-usage-counts-disabled">Usage counts are off because your browser asks sites not to track you.</p>}
      <div role="status">{!saved && <p>This choice couldn't be saved on this device.</p>}</div>
    </section>

    <h2>Hosting</h2>
    <p>The site is hosted on Cloudflare Pages. Like any web host, Cloudflare receives your IP address and browser details when your browser loads the site. Cloudflare Web Analytics, which would add a script to the page, is turned off for this site. Cloudflare still handles each request and keeps its own records under its privacy policy.</p>

    <h2>Donations through Ko-fi</h2>
    <p>The <strong>Donate on Ko-fi</strong> link opens Ko-fi, a separate website run by Ko-fi Labs Limited in the United Kingdom. Nothing from the calculators is sent with the link. If you donate, Ko-fi's privacy policy applies. Ko-fi collects your payment details and identifiers, IP address, device data and cookies, including advertising cookies, keeps purchase records for 7 years, and may transfer data outside the UK and EEA. Ko-fi may share your name, email address, the amount and any message you write with the person who runs Ocker Calcs.</p>

    <h2>Emails</h2>
    <p>If you email <a href={`mailto:${contactAddress}`}>{contactAddress}</a>, your email is kept in a Gmail account, and Google's terms and privacy policy apply.</p>

    <h2>How these details are used</h2>
    <p>The person who runs Ocker Calcs uses donor and email details only to reply or to say thanks. They're never shared or sold. To have the copy held by the person who runs Ocker Calcs deleted, email <a href={`mailto:${contactAddress}`}>{contactAddress}</a>. Ko-fi keeps its own records under its privacy policy.</p>
  </main>
}

export function ChangesPage() {
  return <main className="about-page site-page" id="main-content" tabIndex={-1}>
    <h1>Changes</h1>
    <p>Each release of Ocker Calcs, newest first. A release that changes results has a new calculator version.</p>
    {changes.map(({ date, tag, version, resultsChanged, sentences }) => <section key={tag} className="release-entry">
      <h2><time dateTime={date}>{formatDate(date, true, 'long')}</time></h2>
      <p>Release {tag} · Calculator version {version}</p>
      <p>Results changed: {resultsChanged ? 'Yes' : 'No'}</p>
      <p>{sentences.join(' ')}</p>
    </section>)}
  </main>
}

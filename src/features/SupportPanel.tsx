import { useId } from 'react'

export function SupportPanel({ heading: Heading }: { heading: 'h2' | 'h3' }) {
  const headingId = useId()

  return <section className="support-panel" aria-labelledby={headingId}>
    <Heading id={headingId}>Help keep Ocker Calcs free</Heading>
    <p>Ocker Calcs is free for every Australian, with no ads, and your figures never leave your device. If it&apos;s been useful, consider supporting it: a gift of $10, $20 or $50 helps keep the tax, super and Age Pension rules up to date and the calculators free for everyone. Donations are optional gifts made through Ko-fi. They aren&apos;t tax deductible and don&apos;t buy advice, support or features. Thanks for using Ocker Calcs, whether you donate or not.</p>
    <a className="secondary-action" href="https://ko-fi.com/ockercalcs" target="_blank" rel="noopener noreferrer">Donate on Ko-fi<span className="sr-only"> (opens in a new tab)</span></a>
  </section>
}

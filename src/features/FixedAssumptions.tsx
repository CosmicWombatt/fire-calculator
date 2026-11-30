export function FixedAssumptions({ lines }: { lines: ReadonlyArray<readonly [label: string, description: string]> }) {
  return <>
    <p><strong>These assumptions are fixed and can't be changed in the calculator:</strong></p>
    <ul>
      {lines.map(([label, description]) => <li key={label}><strong>{label}</strong>{description}</li>)}
    </ul>
  </>
}

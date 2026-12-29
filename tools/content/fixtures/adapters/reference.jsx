import { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './theme.js';

const runId = 'run_2026_12_06_volcanic_crane_frosted_cedar_pine_1792';

export function mount({ Input, Link = 'a', Table }) {
  function Reference() {
    useLayoutEffect(() => {
      document.documentElement.dataset.fixtureReady = 'true';
    }, []);

    return (
      <main>
        <h1>Content Contract reference</h1>
        <form aria-label="Run filters">
          <Input id="visible-label" name="run" label="Run ID" />
          <Input id="hidden-label" name="owner" label="Owner" hiddenLabel />
        </form>
        <nav aria-label="Report sections">
          <Link id="existing-anchor" href="#run-summary">Run summary</Link>
          <Link id="missing-anchor" href="#missing-details">Missing details</Link>
        </nav>
        <section aria-labelledby="run-summary">
          <h2 id="run-summary">Run summary</h2>
          <p id="wrapped-run" className="wrap">{runId}</p>
          <p id="clipped-run" className="clip">{runId}</p>
        </section>
        <div id="results" className="table-scroll" role="region" aria-label="Run results" tabIndex={0}>
          <Table.Root>
            <Table.Header>
              <Table.Row>
                <Table.Head scope="col">Run</Table.Head>
                <Table.Head scope="col">State</Table.Head>
                <Table.Head scope="col" className="terminal">Last column</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              <Table.Row><Table.Cell>Run 1792</Table.Cell><Table.Cell>Ready</Table.Cell><Table.Cell>Archived</Table.Cell></Table.Row>
            </Table.Body>
          </Table.Root>
        </div>
        {document.documentElement.dataset.remediation === '1' && (
          <section id="remediation" aria-labelledby="remediation-heading">
            <h2 id="remediation-heading">Run ownership</h2>
            <form aria-label="Ownership filters">
              <Input id="remediation-full-label" name="campaign-owner" label="Campaign owner" />
              <Input id="remediation-clipped-label" name="clipped-campaign-owner"
                label={<span className="remediation-label-clip">Campaign owner</span>} />
            </form>
            <p>Runs <output id="remediation-visible-count">1</output></p>
            <p>Runs <output id="remediation-transparent-count" className="remediation-transparent">1</output></p>
            <data id="remediation-machine-count" value="1" hidden />
          </section>
        )}
      </main>
    );
  }

  createRoot(document.getElementById('app')).render(<Reference />);
}

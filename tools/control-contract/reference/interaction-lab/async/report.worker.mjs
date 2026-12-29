import { report } from './report.mjs';

const queue = new MessageChannel();
let job;
let progress;

function finish(result) {
  job = undefined;
  self.postMessage(result);
  self.close();
}

function advance() {
  if (!job) return;
  try {
    const { done, value } = job.next();
    if (done) return finish({ state: 'Success', markdown: value });
    const percent = Math.floor(value.checked * 100 / value.total);
    if (progress !== percent) {
      progress = percent;
      self.postMessage({ state: 'Pending', progress });
    }
    // Yield to cancellation between batches without waiting for the UI or a clock.
    queue.port2.postMessage(null);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    finish({ state: 'Error', error: error.message });
  }
}

queue.port1.onmessage = advance;
self.onmessage = ({ data }) => {
  if (data === 'cancel') {
    job.return();
    finish({ state: 'Cancelled' });
  } else {
    job = report(data);
    advance();
  }
};

import React from 'react';
import { reportError } from './bugReport.js';
import BugReportModal from './BugReportModal.jsx';

// If a screen crashes, show a way out instead of a blank page, and send the
// error in (see bugReport.js).
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, report: false };
  }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error, info) {
    const e = error instanceof Error ? error : new Error(String(error));
    if (info && info.componentStack) e.stack = `${e.stack || ''}\nComponents:${info.componentStack}`.slice(0, 6000);
    reportError(e, 'screen crashed');
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="bv-bug-overlay">
        <div className="bv-bug-modal" style={{ textAlign: 'center' }}>
          <h2 className="bv-bug-title">Something Went Wrong</h2>
          <p className="bv-bug-text">The game hit an error. It has been reported. Reloading usually fixes it; your games are saved.</p>
          <div className="bv-bug-row">
            <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--iron bv-bug-btn" onClick={() => this.setState({ report: true })}>Tell us more</button>
            <button className="bv-menu-btn bv-menu-btn-small bv-menu-btn--ember bv-bug-btn" onClick={() => window.location.reload()}>Reload</button>
          </div>
        </div>
        {this.state.report ? <BugReportModal onClose={() => this.setState({ report: false })} /> : null}
      </div>
    );
  }
}

// Mining and resources page: an error boundary around each tab and the detail panel, so one malformed part of a data
// file shows a notice for that part instead of a blank page. `resetKey` clears it when the view changes.
import { Component, type ReactNode } from "react";
import { Alert } from "../ui/Alert.tsx";

interface Props { what: string; resetKey: string; children: ReactNode }
interface State { err: string; key: string }

export class Boundary extends Component<Props, State> {
  state: State = { err: "", key: this.props.resetKey };
  static getDerivedStateFromError(e: unknown): Partial<State> {
    return { err: e instanceof Error ? e.message : String(e) };
  }
  static getDerivedStateFromProps(p: Props, s: State): Partial<State> | null {
    return p.resetKey !== s.key ? { err: "", key: p.resetKey } : null;
  }
  componentDidCatch(e: unknown) {
    console.warn(`resources: ${this.props.what} failed to show`, e);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <Alert tone="critical" title={`Could not show ${this.props.what}`}>
        Part of the data file is not in the shape this page reads ({this.state.err}). The other tabs still work; try the other game version or reload.
      </Alert>
    );
  }
}

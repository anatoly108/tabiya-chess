import { Component, type ReactNode } from 'react';

/**
 * Catches what goes wrong while a page is drawn. Without it the whole window would turn blank; with it
 * the rest of the app goes on, and the next page is a fresh start.
 */
export class Mishap extends Component<{ place: string; children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidUpdate({ place }: { place: string }) {
    if (this.state.error && place !== this.props.place) this.setState({ error: null });
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="page finished" role="alert">
        <h1>Something went wrong here</h1>
        <p>This page could not be shown. Your games and your practice are safe, and all other pages work.</p>
        <div className="row"><button className="button primary" onClick={() => location.reload()}>Try again</button></div>
        <p className="hint">{error.message}</p>
      </div>
    );
  }
}

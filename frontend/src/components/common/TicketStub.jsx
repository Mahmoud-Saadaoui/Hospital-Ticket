// DESIGN.md §1, the signature: a card cut like a ticket. A dashed perforation
// with a half-circle notch at each end separates the main part from the stub.
// `layout="row"` puts the stub at the inline end (desktop), `"column"` below.
// `className` and other props go on the wrapper, which carries any shadow
// (a mask on the ticket itself would clip it).
const TicketStub = ({ main, stub, layout = "column", className = "", ...rest }) => (
  <div className={`ticket-wrap ${className}`.trim()} {...rest}>
    <div className={`ticket ticket--${layout}`}>
      <div className="ticket__main">{main}</div>
      <div className="ticket__perf" aria-hidden="true" />
      <div className="ticket__stub">{stub}</div>
    </div>
  </div>
);

export default TicketStub;

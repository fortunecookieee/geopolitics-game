import { ErrorPanel } from "@/components/ErrorPanel";
import { TerminalChoice } from "@/components/hud/TerminalChoice";

export default function NotFound() {
  return (
    <ErrorPanel label="[ 404 ] Not found" code="Signal lost" headline="That page does not exist.">
      <TerminalChoice href="/" primary>
        Back to GeoDominion
      </TerminalChoice>
    </ErrorPanel>
  );
}

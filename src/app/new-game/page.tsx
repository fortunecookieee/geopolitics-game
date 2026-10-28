import type { Metadata } from "next";
import { NewGameScreen } from "@/components/newgame/NewGameScreen";

export const metadata: Metadata = { title: "New campaign · GeoDominion" };

export default function NewGamePage() {
  return <NewGameScreen />;
}

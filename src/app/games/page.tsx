import type { Metadata } from "next";
import { MyGamesScreen } from "@/components/games/MyGamesScreen";

export const metadata: Metadata = { title: "My games · GeoDominion" };

export default function MyGamesPage() {
  return <MyGamesScreen />;
}

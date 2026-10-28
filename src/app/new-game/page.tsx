import type { Metadata } from "next";
import { NewGameScreen } from "@/components/newgame/NewGameScreen";
import { ThemeMarker, type SearchParams } from "@/components/ThemeMarker";

export const metadata: Metadata = { title: "New campaign · GeoDominion" };

export default function NewGamePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <ThemeMarker routeDefault="dark" searchParams={searchParams} />
      <NewGameScreen />
    </>
  );
}

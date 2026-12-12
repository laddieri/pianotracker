import { useEffect } from "react";
import { AppProvider, useApp } from "./lib/store";
import { DadProvider, useDad } from "./lib/dad";
import { go, useRoute } from "./lib/router";
import { Home } from "./screens/Home";
import { ItemScreen } from "./screens/Item";
import { Celebrate } from "./screens/Celebrate";
import { DadMenu } from "./screens/dad/DadMenu";
import { LoadBook } from "./screens/dad/LoadBook";
import { Calibrate } from "./screens/dad/Calibrate";
import { Warmup } from "./screens/dad/Warmup";
import { PinPad } from "./components/PinPad";
import { useFullscreenOnTap } from "./lib/fullscreen";
import { PracticeProvider } from "./lib/practiceTimer";
import { GoalMetBanner } from "./components/PracticeRing";

function Routes() {
  const route = useRoute();
  const { ready, settings } = useApp();
  const dad = useDad();
  const isDadRoute = route[0] === "dad";
  // Not on Dad tools: the file picker and downloads need the normal screen.
  useFullscreenOnTap(settings.autoFullscreen && !isDadRoute);

  // Dad screens need Dad mode; when it times out, fall back to Home.
  useEffect(() => {
    if (isDadRoute && !dad.active) go();
  }, [isDadRoute, dad.active]);

  if (!ready) return <div className="page-msg">Loading…</div>;

  if (isDadRoute) {
    if (!dad.active) return null;
    if (route[1] === "load") return <LoadBook bookId={route[2]} />;
    if (route[1] === "calibrate" && route[2]) return <Calibrate bookId={route[2]} />;
    if (route[1] === "warmup") return <Warmup />;
    return <DadMenu />;
  }
  if (route[0] === "item" && route[1])
    return <ItemScreen key={route.join("/")} itemId={route[1]} fromWarmup={route[2] === "warmup"} />;
  if (route[0] === "book" && route[1]) return <Home bookId={route[1]} />;
  if (route[0] === "celebrate") return <Celebrate />;
  return <Home />;
}

export function App() {
  return (
    <AppProvider>
      <DadProvider>
        <PracticeProvider>
          <Routes />
          <GoalMetBanner />
          <PinPad />
        </PracticeProvider>
      </DadProvider>
    </AppProvider>
  );
}

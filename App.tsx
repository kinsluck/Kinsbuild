import { mount, View } from "nsh";
import { Window } from "nsh/desktop";
import { Home } from "./screens/Home";

function App() {
  return <Home />;
}

mount(() => (
  <Window id="main" title="大乱斗出装工坊">
    <View
      class="flex-1 bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      style={{ fontFamily: "SimSun" }}
    >
      <App />
    </View>
  </Window>
));

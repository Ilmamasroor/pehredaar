import { useNavigate } from "react-router-dom";
import AppBar from "../components/AppBar.jsx";
import ModeCard from "../components/ModeCard.jsx";
import { AUTO_OFF_MODES, MODE } from "../shared/constants.js";
import { MODE_HINT, MODE_LABEL } from "../shared/labels.js";

const ORDER = [
  MODE.MILK,
  MODE.PRESSURE_COOKER,
  MODE.ONION,
  MODE.MASALA,
  MODE.SIMMER,
];

export default function ModePicker() {
  const navigate = useNavigate();

  return (
    <div className="screen">
      <AppBar
        title="What's cooking?"
        subtitle="Pick a mode"
        onBack={() => navigate("/")}
      />

      <p className="lede">
        Each mode watches the pot its own way. You can stop any time.
      </p>

      <div className="mode-list">
        {ORDER.map((mode) => (
          <ModeCard
            key={mode}
            mode={mode}
            label={MODE_LABEL[mode]}
            hint={MODE_HINT[mode]}
            autoOff={AUTO_OFF_MODES.includes(mode)}
            onClick={() => navigate(`/setup/${mode}`)}
          />
        ))}
      </div>

      <p className="footnote">
        Modes with auto-off can turn the gas down or off on their own.
      </p>
    </div>
  );
}

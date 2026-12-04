# sx-ui · 0.1.0

Button, Checkbox, Radio, Switch, Input, Select, Slider, FilePicker, DatePicker, TimePicker, SegmentedControl, SettingsCard, Dialog, AlertDialog, ConfirmDialog, PromptDialog. Form controls accept native element properties. Dialog renders into the document body through a React portal and uses the native modal top layer, focus handling and Escape. Install React and React DOM 18 or 19 alongside the package and import `@sx-group/ui/styles.css`. Define theme tokens on the document root so the portal inherits them.

Use the workspaces in this repository or install the corresponding npm tarballs from the same version set. TypeScript sources are exposed through package exports and are compiled by the consumer bundler. React and Framer Motion versions are declared in the relevant package manifest. Run npm test in the package or npm run test:design at the workspace root.

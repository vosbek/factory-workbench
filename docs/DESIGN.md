# Workbench design

The audience is an engineering team deciding which work can become a trustworthy repeatable process. The opening view answers one question: what evidence supports this candidate, and what still needs qualification?

Palette: deep teal `#183c43` for navigation, slate `#213e45` for text, paper blue `#f3f6f7` for the workspace, green `#177269` for actions, pale green `#e8f2f0` for observed structure, and amber `#83590d` for qualification gaps. These distinguish navigation, evidence, action, and uncertainty without implying that every observed item has passed verification.

Typography: Trebuchet MS for restrained display headings, Segoe UI / Arial for working text, and Consolas for editable contracts. System fonts keep the application offline and avoid external requests.

Layout: a persistent lifecycle navigation, a compact collection-scope strip, a candidate list, and a focused inspection panel. The signature is the process diagram with a visible fence and a separate gardener return path. The diagram is explicitly proposed; observed handoffs and supporting sources are inspected underneath it.

The initial alternative was a generic score dashboard. It was rejected because a single readiness score hides missing evidence and implies unwarranted precision. The final layout reports observed repositories, source observations, and candidate activity coverage with definitions.

The interface supports narrow screens, keyboard focus, labeled upload controls, reduced motion, and automated accessibility scans. The browser gate laboratory is deliberately labeled simulation; real imported evidence has a separate action and uses the current evaluation time.

import { Montserrat, Open_Sans } from "next/font/google";

/** WordPress's section fonts (Inter is the site font already). */
const montserrat = Montserrat({ subsets: ["latin"], weight: ["700"], variable: "--mr-font-montserrat", display: "swap", preload: false });
const openSans = Open_Sans({ subsets: ["latin"], weight: ["400", "600"], style: ["normal", "italic"], variable: "--mr-font-opensans", display: "swap", preload: false });

export const sectionFonts = `${montserrat.variable} ${openSans.variable}`;

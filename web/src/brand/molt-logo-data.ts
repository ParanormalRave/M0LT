// M0LT mark geometry — hand-authored to match the approved asset "Green Molting M Logo.png".
// Coordinate space: 1254 x 1254 (the source PNG).
// The green M below is a hand-authored vector contour (not a bitmap trace): keep it
// minimal and edit by hand only, following the landmark notes on the path itself.

export const MARK_VIEWBOX = "0 0 1254 1254";

/**
 * The green M silhouette — hand-authored single closed contour.
 * Landmarks (viewBox units): left edge x=291, right edge x=873, feet cut on a
 * parallel ~32.7° brush angle (both tips lean left), valley ~(626,498),
 * flare tip (920,385), bbox x 291–920 / y 340–851.
 */
export const MARK_GREEN_PATH = "M416 340C464 340 477 350 507 380L621 494C624 497 630 494 633 491L743 372C766 347 803 340 828 340C870 340 915 373 922 385C892 391 867 398 862 404C830 441 800 477 779 500C759 520 739 530 703 536C676 531 663 527 648 520C675 550 697 566 722 566C748 566 757 556 764 552C778 544 825 486 845 486C860 486 873 498 873 512L873 772L748 852L748 614C730 632 700 656 688 668C674 688 628 688 614 668C558 609 503 546 447 492C445 486 417 483 417 493L417 771L291 852L291 452C291 390 347 340 416 340Z";

/**
 * The old skin: dashed outline, three chains (the gaps are part of the mark —
 * the skin is already partly detached). Drawn behind the green M.
 * dashOffset centres the first dash on the chain's first dash position.
 */
export const MARK_OUTLINE_CHAINS = {
  a: { d: "M953.4 389.7C955.1 393.5 957.9 399.4 963.8 412.4C969.8 425.4 985.0 448.3 989.3 467.9C993.7 487.5 989.8 509.2 989.9 529.9C990.0 550.6 989.9 571.4 989.9 592.0C989.9 612.7 989.9 633.2 989.9 653.6C989.9 674.1 990.6 694.9 989.9 714.6C989.3 734.3 990.9 753.4 986.0 771.7C981.0 790.0 973.1 810.0 960.0 824.5C946.9 838.9 927.0 851.6 907.4 858.6C887.7 865.7 857.2 864.8 842.2 866.7C827.2 868.6 821.5 869.3 817.4 869.8", dashArray: "31 29" },
  b: { d: "M369.0 870.3C373.1 869.6 379.5 868.6 393.7 866.4C407.9 864.2 436.2 864.8 454.2 857.0C472.2 849.1 490.4 834.4 501.8 819.5C513.3 804.5 519.1 785.5 523.0 767.2C526.9 748.9 524.7 729.2 525.0 709.8C525.4 690.4 525.0 664.6 525.0 650.6C525.0 636.5 525.0 629.7 525.0 625.6", dashArray: "31 28" },
  c: { d: "M550.5 671.9C553.1 675.2 556.8 679.8 566.1 691.4C575.4 703.1 592.5 726.7 606.4 741.9C620.4 757.1 633.5 779.4 649.9 782.4C666.2 785.4 691.7 765.2 704.7 759.8C717.7 754.5 724.0 751.9 727.8 750.3", dashArray: "31 30" },
} as const;

/** Stroke geometry of the dashed outline, in viewBox units. */
export const MARK_OUTLINE_WIDTH = 19;
export const MARK_OUTLINE_DASH_OFFSET = -9.5;

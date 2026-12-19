/**
 * The card a prompt is about to take from the drawer, with its BOOST spelled out
 * (issue #1752: Harry Dresden's Kinetic Rings asks "Place <card> on Kinetic Rings?" and
 * the release reads the placed cards' BOOST, which players could not recall). The face is
 * the caller's own `CardFace`, so hover / press-and-hold previews work as everywhere.
 */
import { ReactNode } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";

export const PromptDrawnCard = ({
  face,
  title,
  boost,
  compact = false,
}: {
  /** the rendered card face (a `CardFace`) */
  face: ReactNode;
  title: string;
  /** the card's BOOST; null = the printed card has none */
  boost: number | null;
  /** phones, and the desktop dock beside a combat: a smaller face */
  compact?: boolean;
}) => (
  <Flex data-testid="pro-prompt-drawn-card" gap="0.6rem" alignItems="center" mb="0.5rem">
    <Box w={compact ? "3.5rem" : "5.5rem"} flexShrink={0} sx={{ aspectRatio: "63 / 88" }}>
      {face}
    </Box>
    <Box minW={0}>
      <Text fontSize="0.7rem" textTransform="uppercase" letterSpacing="0.05em" color="brand.parchment" opacity={0.7}>
        Drawn card
      </Text>
      <Text fontWeight="bold" color="brand.parchment" noOfLines={2} data-testid="pro-prompt-drawn-title">
        {title}
      </Text>
      <Text
        as="span"
        display="inline-block"
        mt="0.15rem"
        px="0.5rem"
        py="0.05rem"
        borderRadius="0.3rem"
        bg="brand.accent"
        color="brand.surfaceDim"
        fontWeight="bold"
        fontSize="0.85rem"
        data-testid="pro-prompt-drawn-boost"
      >
        {boost === null ? "No BOOST" : `BOOST ${boost}`}
      </Text>
    </Box>
  </Flex>
);

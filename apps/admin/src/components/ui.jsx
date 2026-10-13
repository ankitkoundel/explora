// src/components/ui.jsx
// Small building blocks every page uses, so pages look alike without each one
// repeating spacing and colours (feature/admin-ui, 2026-10-12).
import React from "react";
import { Box, Flex, Heading, Text } from "@chakra-ui/react";
import { UI } from "../theme";

/** Top of every page: the title, one plain line on what the page is for, and
 *  the page's main buttons on the right. */
export function PageHeader({ title, description, actions }) {
  return (
    <Flex align="flex-start" justify="space-between" gap={4} wrap="wrap" mb={6}>
      <Box maxW="70ch">
        <Heading as="h1" fontSize="28px" lineHeight="1.15">
          {title}
        </Heading>
        {description ? (
          <Text mt={1.5} color={UI.muted} fontSize="md">
            {description}
          </Text>
        ) : null}
      </Box>
      {actions ? (
        <Flex gap={2} wrap="wrap" align="center">
          {actions}
        </Flex>
      ) : null}
    </Flex>
  );
}

/** A white surface with a thin border. `title` gives it a heading row. */
export function Panel({ title, description, actions, children, ...rest }) {
  return (
    <Box bg="white" borderWidth="1px" borderColor={UI.line} borderRadius="14px" p={5} {...rest}>
      {title ? (
        <Flex align="flex-start" justify="space-between" gap={3} mb={4} wrap="wrap">
          <Box>
            <Heading as="h2" fontSize="lg">
              {title}
            </Heading>
            {description ? (
              <Text mt={0.5} fontSize="sm" color={UI.muted}>
                {description}
              </Text>
            ) : null}
          </Box>
          {actions}
        </Flex>
      ) : null}
      {children}
    </Box>
  );
}

/** One number with what it means underneath. */
export function Figure({ label, value, hint, tone }) {
  return (
    <Box>
      <Text fontSize="sm" fontWeight={700} color={UI.muted}>
        {label}
      </Text>
      <Text fontFamily="heading" fontWeight={800} fontSize="34px" lineHeight="1.1" color={tone || UI.ink}>
        {value ?? "—"}
      </Text>
      {hint ? (
        <Text fontSize="sm" color={UI.muted} mt={0.5}>
          {hint}
        </Text>
      ) : null}
    </Box>
  );
}

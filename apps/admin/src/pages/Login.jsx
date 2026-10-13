// Admin/src/pages/Login.jsx
// Restyled 2026-10-12 (feature/admin-ui): deep-teal page with the monkey;
// sign-in logic unchanged.
import React, { useState } from "react";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Image,
  Input,
  Text,
  VStack,
} from "@chakra-ui/react";
import { useNavigate } from "react-router-dom";
import { login } from "../api/client";
import { UI } from "../theme";
import monkey from "../assets/monkey.png";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const onSubmit = async (e) => {
    e?.preventDefault();
    setError("");
    if (!username || !password) {
      setError("Enter username and password.");
      return;
    }
    setBusy(true);
    try {
      await login(username, password);
      navigate("/", { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        setError("Too many attempts. Wait 15 minutes and try again.");
      } else if (status === 401) {
        setError("Wrong username or password.");
      } else {
        setError("Cannot reach the server. Is the backend running? (The free Render server can take a minute to wake up — try again.)");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Flex minH="100vh" align="center" justify="center" bg={UI.sidebar} px={4}>
      <Box as="form" onSubmit={onSubmit} bg="white" p={8} borderRadius="18px" w="100%" maxW="380px">
        <VStack spacing={5} align="stretch">
          <Flex direction="column" align="center" gap={2}>
            <Image src={monkey} alt="" boxSize="64px" />
            <Heading fontSize="24px">QuickRead Admin</Heading>
            <Text fontSize="sm" color={UI.muted}>
              Sign in to manage the app.
            </Text>
          </Flex>
          <FormControl>
            <FormLabel>Username</FormLabel>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
          </FormControl>
          <FormControl>
            <FormLabel>Password</FormLabel>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </FormControl>
          {error ? (
            <Text color="red.600" fontSize="sm" role="alert">
              {error}
            </Text>
          ) : null}
          <Button type="submit" colorScheme="teal" isLoading={busy} size="lg">
            Sign in
          </Button>
        </VStack>
      </Box>
    </Flex>
  );
}

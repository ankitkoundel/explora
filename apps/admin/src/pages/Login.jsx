// Admin/src/pages/Login.jsx
import React, { useState } from "react";
import {
  Box,
  Button,
  FormControl,
  FormLabel,
  Heading,
  Input,
  Text,
  VStack,
} from "@chakra-ui/react";
import { useNavigate } from "react-router-dom";
import { login } from "../api/client";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const onSubmit = async () => {
    setError("");
    if (!username || !password) {
      setError("Enter username and password.");
      return;
    }
    setBusy(true);
    try {
      await login(username, password);
      navigate("/", { replace: true });
    } catch (e) {
      const status = e?.response?.status;
      if (status === 429) {
        setError("Too many attempts. Wait 15 minutes and try again.");
      } else if (status === 401) {
        setError("Invalid credentials.");
      } else {
        setError("Cannot reach the server. Is the backend running?");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      minH="100vh"
      display="flex"
      alignItems="center"
      justifyContent="center"
      bg="gray.50"
    >
      <Box bg="white" p={8} rounded="lg" shadow="md" w="360px">
        <VStack spacing={5} align="stretch">
          <Heading size="md" textAlign="center">
            QuickRead Admin
          </Heading>
          <FormControl>
            <FormLabel>Username</FormLabel>
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
              autoComplete="username"
            />
          </FormControl>
          <FormControl>
            <FormLabel>Password</FormLabel>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              onKeyDown={(e) => e.key === "Enter" && onSubmit()}
            />
          </FormControl>
          {error ? (
            <Text color="red.500" fontSize="sm">
              {error}
            </Text>
          ) : null}
          <Button colorScheme="teal" onClick={onSubmit} isLoading={busy}>
            Sign in
          </Button>
        </VStack>
      </Box>
    </Box>
  );
}

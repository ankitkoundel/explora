// src/pages/Categories.jsx

import React, { useState } from "react";
import {
  Box,
  Heading,
  VStack,
  HStack,
  Input,
  Button,
  List,
  ListItem,
  Text,
  IconButton,
  useToast,
} from "@chakra-ui/react";
import { DeleteIcon } from "@chakra-ui/icons";

const Categories = () => {
  const [category, setCategory] = useState("");
  const [categories, setCategories] = useState([
    "Science",
    "Technology",
    "Fashion",
    "Food",
    "World",
  ]);
  const toast = useToast();

  const addCategory = () => {
    const trimmed = category.trim();
    if (!trimmed) return;
    if (categories.includes(trimmed)) {
      toast({
        title: "Duplicate!",
        description: "Category already exists.",
        status: "warning",
        duration: 2000,
        isClosable: true,
      });
      return;
    }
    setCategories((prev) => [...prev, trimmed]);
    setCategory("");
    toast({
      title: "Added!",
      description: `Category "${trimmed}" created.`,
      status: "success",
      duration: 2000,
      isClosable: true,
    });
  };

  const deleteCategory = (name) => {
    setCategories((prev) => prev.filter((c) => c !== name));
    toast({
      title: "Deleted!",
      description: `Category "${name}" removed.`,
      status: "info",
      duration: 2000,
      isClosable: true,
    });
  };

  return (
    <Box p={6}>
      <Heading fontSize="xl" mb={4}>
        Manage Categories
      </Heading>

      <HStack spacing={4} mb={6}>
        <Input
          placeholder="New category name"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
        <Button colorScheme="blue" onClick={addCategory}>
          Add
        </Button>
      </HStack>

      <VStack align="stretch" spacing={3}>
        <List spacing={2}>
          {categories.map((cat, index) => (
            <ListItem
              key={index}
              p={3}
              bg="gray.100"
              borderRadius="md"
              display="flex"
              justifyContent="space-between"
              alignItems="center"
            >
              <Text>{cat}</Text>
              <IconButton
                icon={<DeleteIcon />}
                size="sm"
                colorScheme="red"
                variant="ghost"
                onClick={() => deleteCategory(cat)}
                aria-label="Delete"
              />
            </ListItem>
          ))}
        </List>
      </VStack>
    </Box>
  );
};

export default Categories;

import React, { useState, useEffect } from "react";
import {
  Box,
  Heading,
  Input,
  Button,
  VStack,
  HStack,
  Image,
  IconButton,
  useToast,
  Spinner,
} from "@chakra-ui/react";
import { DeleteIcon } from "@chakra-ui/icons";
import client from "../api/client";
import { PageHeader } from "../components/ui";

const CategoryManager = () => {
  const [categories, setCategories] = useState([]);
  const [title, setTitle] = useState("");
  const [image, setImage] = useState(null);
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  const fetchCategories = async () => {
    try {
      const res = await client.get("/api/category/all");
      setCategories(res.data);
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleAddCategory = async () => {
    if (!title || !image) {
      toast({
        title: "Title and image are required.",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    const formData = new FormData();
    formData.append("title", title);
    formData.append("image", image);

    try {
      setLoading(true);
      const res = await client.post(
        "/api/category/add-with-image",
        formData
      );
      toast({
        title: "Category added!",
        status: "success",
        duration: 2000,
        isClosable: true,
      });
      setTitle("");
      setImage(null);
      fetchCategories();
    } catch (error) {
      console.error("Error adding category:", error);
      toast({
        title: "Failed to add category.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await client.delete(`/api/category/${id}`);
      toast({
        title: "Category deleted.",
        status: "info",
        duration: 2000,
        isClosable: true,
      });
      fetchCategories();
    } catch (error) {
      console.error("Error deleting category:", error);
      toast({
        title: "Error deleting category.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    }
  };

  return (
    <Box>
      <PageHeader title="Manage Categories" description="Categories readers can filter by. Each needs a name and a picture." />

      <HStack spacing={4} mb={6}>
        <Input
          placeholder="New category name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Input
          type="file"
          accept="image/*"
          onChange={(e) => setImage(e.target.files[0])}
        />
        <Button colorScheme="teal" onClick={handleAddCategory} isLoading={loading}>
          Add
        </Button>
      </HStack>

      {categories.length === 0 ? (
        <Spinner />
      ) : (
        <VStack spacing={3} align="stretch">
          {categories.map((category) => (
            <HStack
              key={category._id}
              bg="gray.100"
              p={4}
              borderRadius="md"
              justifyContent="space-between"
            >
              <HStack>
                <Image
                  src={category.image}
                  alt={category.title}
                  boxSize="60px"
                  objectFit="cover"
                  borderRadius="md"
                />
                <Box fontWeight="semibold">{category.title}</Box>
              </HStack>
              <IconButton
                icon={<DeleteIcon />}
                colorScheme="red"
                onClick={() => handleDelete(category._id)}
              />
            </HStack>
          ))}
        </VStack>
      )}
    </Box>
  );
};

export default CategoryManager;

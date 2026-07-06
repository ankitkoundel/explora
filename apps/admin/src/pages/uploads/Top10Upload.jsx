import React, { useState } from "react";
import {
  Box,
  Input,
  Textarea,
  Button,
  Heading,
  VStack,
  FormLabel,
  FormControl,
  useToast,
} from "@chakra-ui/react";
import axios from "axios";

const Top10Upload = () => {
  const toast = useToast();

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [points, setPoints] = useState(Array(10).fill(""));
  const [images, setImages] = useState(Array(10).fill(null));
  const [loading, setLoading] = useState(false);

  const handlePointChange = (index, value) => {
    const updatedPoints = [...points];
    updatedPoints[index] = value;
    setPoints(updatedPoints);
  };

  const handleImageChange = (index, file) => {
    const updatedImages = [...images];
    updatedImages[index] = file;
    setImages(updatedImages);
  };

  const handleSubmit = async () => {
    if (!title || !category || points.includes("") || images.includes(null)) {
      toast({
        title: "Validation Error",
        description: "All fields and files are required.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    try {
      setLoading(true);
      const formData = new FormData();
      formData.append("title", title);
      formData.append("category", category);
      points.forEach((pt, idx) => formData.append(`points${idx + 1}`, pt));
      images.forEach((img, idx) => formData.append(`images${idx + 1}`, img));

      const response = await axios.post("http://localhost:5000/api/top10/upload", formData);
      console.log("✅ Upload Success:", response.data);

      toast({
        title: "Upload Successful",
        description: "Top 10 entry uploaded successfully!",
        status: "success",
        duration: 3000,
        isClosable: true,
      });

      setTitle("");
      setCategory("");
      setPoints(Array(10).fill(""));
      setImages(Array(10).fill(null));
    } catch (error) {
      console.error("🔥 Upload Error:", error.message);
      toast({
        title: "Upload Failed",
        description: "Something went wrong. Try again.",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box p={6}>
      <Heading mb={6}>Upload Top 10 Entry</Heading>
      <VStack spacing={4} align="stretch">
        <FormControl>
          <FormLabel>Title</FormLabel>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </FormControl>

        <FormControl>
          <FormLabel>Category</FormLabel>
          <Input value={category} onChange={(e) => setCategory(e.target.value)} />
        </FormControl>

        {/* Reordered: 1 Point + 1 Image grouped together */}
        {[...Array(10)].map((_, index) => (
          <Box key={index}>
            <FormControl mb={2}>
              <FormLabel>Point {index + 1}</FormLabel>
              <Textarea
                value={points[index]}
                onChange={(e) => handlePointChange(index, e.target.value)}
              />
            </FormControl>

            <FormControl mb={4}>
              <FormLabel>Image {index + 1}</FormLabel>
              <Input
                type="file"
                accept="image/*"
                onChange={(e) => handleImageChange(index, e.target.files[0])}
              />
            </FormControl>
          </Box>
        ))}

        <Button colorScheme="teal" onClick={handleSubmit} isLoading={loading}>
          Upload
        </Button>
      </VStack>
    </Box>
  );
};

export default Top10Upload;

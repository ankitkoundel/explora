import React, { useState } from "react";
import {
  Box, Input, Textarea, Button, Heading, VStack, FormLabel, FormControl, useToast
} from "@chakra-ui/react";
import axios from "axios";

const MovieMinuteUpload = () => {
  const toast = useToast();

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [image, setImage] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!title || !summary || !image) {
      toast({
        title: "Validation Error",
        description: "All fields are required.",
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
      formData.append("summary", summary);
      formData.append("image1", image);

      const response = await axios.post("http://localhost:5000/api/movie-minute/upload", formData);
      console.log("✅ Upload Success:", response.data);

      toast({
        title: "Upload Successful",
        description: "Movie Minute uploaded successfully!",
        status: "success",
        duration: 3000,
        isClosable: true,
      });

      setTitle("");
      setSummary("");
      setImage(null);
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
      <Heading mb={6}>Upload Movie Minute</Heading>
      <VStack spacing={4} align="stretch">
        <FormControl>
          <FormLabel>Title</FormLabel>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </FormControl>

        <FormControl>
          <FormLabel>Summary</FormLabel>
          <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} />
        </FormControl>

        <FormControl>
          <FormLabel>Image</FormLabel>
          <Input
            type="file"
            accept="image/*"
            onChange={(e) => setImage(e.target.files[0])}
          />
        </FormControl>

        <Button
          colorScheme="teal"
          onClick={handleSubmit}
          isLoading={loading}
        >
          Upload
        </Button>
      </VStack>
    </Box>
  );
};

export default MovieMinuteUpload;

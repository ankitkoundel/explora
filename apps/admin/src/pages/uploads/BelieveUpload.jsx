import React, { useState } from "react";
import {
  Box,
  Button,
  Input,
  Textarea,
  VStack,
  Heading,
  useToast,
} from "@chakra-ui/react";
import axios from "axios";

const BelieveUpload = () => {
  const [title, setTitle] = useState("");
  const [fact, setFact] = useState("");
  const [image, setImage] = useState(null);
  const toast = useToast();

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!title || !fact || !image) {
      toast({
        title: "All fields are required",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    const formData = new FormData();
    formData.append("title", title);
    formData.append("fact", fact);
    formData.append("image", image);

    try {
      const response = await axios.post(
        "http://localhost:5000/api/believe/upload",
        formData
      );

      toast({
        title: "Upload successful",
        status: "success",
        duration: 3000,
        isClosable: true,
      });

      setTitle("");
      setFact("");
      setImage(null);
    } catch (err) {
      console.error(err);
      toast({
        title: "Upload failed",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    }
  };

  return (
    <Box maxW="600px" mx="auto" mt={10}>
      <Heading mb={6}>Believe It or Not Upload</Heading>
      <form onSubmit={handleSubmit}>
        <VStack spacing={4} align="stretch">
          <Input
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Textarea
            placeholder="Fact"
            value={fact}
            onChange={(e) => setFact(e.target.value)}
          />
          <Input
            type="file"
            accept="image/*"
            onChange={(e) => setImage(e.target.files[0])}
          />
          <Button type="submit" colorScheme="teal">
            Upload
          </Button>
        </VStack>
      </form>
    </Box>
  );
};

export default BelieveUpload;
